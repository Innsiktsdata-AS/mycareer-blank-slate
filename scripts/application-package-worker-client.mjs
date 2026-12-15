import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const base = new URL(process.env.APPLICATION_PACKAGE_APP_URL ?? "https://karrierenmin.no");
if (base.protocol !== "https:" || base.username || base.password)
  throw new Error("https_application_url_required");
if (base.hostname !== "127.0.0.1" && base.hostname !== "localhost") {
  if (process.env.KM_ROLE !== "Prod" || readFileSync("/run/secrets/km_role", "utf8").trim() !== "Prod")
    throw new Error("prod_executor_required");
}
const secret = readFileSync(process.env.APPLICATION_PACKAGE_WORKER_SECRET_FILE, "utf8").trim();
if (!secret) throw new Error("worker_secret_required");
const mode = process.argv[2];
const preflight = mode === "--preflight" || mode === "--hold135";
if (!preflight && process.env.APPLICATION_PACKAGE_CLIENT_ENABLED !== "true")
  throw new Error("worker_client_not_enabled");
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    stopping = true;
  });

async function call(path) {
  const response = await fetch(new URL(path, base), {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", "x-worker-secret": secret },
    body: "{}",
    signal: AbortSignal.timeout(180_000),
  });
  const text = await response.text();
  if (text.length > 65536) throw new Error("response_too_large");
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = {};
  }
  // Never log the response body: a worker response may contain identifiers.
  return { status: response.status, body };
}

if (preflight) {
  const started = Date.now();
  const { status, body } = await call(
    `/api/internal/application-package-preflight${mode === "--hold135" ? "?mode=hold135" : ""}`,
  );
  const ok = status === 200 && body.ok === true;
  console.log(JSON.stringify({ status, ok, elapsedMs: Date.now() - started }));
  if (!ok) process.exitCode = 1;
} else {
  while (!stopping) {
    let delay = 15000;
    try {
      const { status, body } = await call("/api/internal/application-package-worker");
      const worked = status === 200 && body.worked === true;
      console.log(JSON.stringify({ time: new Date().toISOString(), status, worked }));
      delay = worked ? 500 : status === 200 ? 15000 : 60000;
    } catch {
      console.error(
        JSON.stringify({ time: new Date().toISOString(), error: "worker_request_failed" }),
      );
      delay = 60000;
    }
    if (!stopping) await sleep(delay);
  }
}
