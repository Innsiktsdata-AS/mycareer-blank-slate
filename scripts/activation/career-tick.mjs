// Uninstalled Prod-only client. No scheduling, DDL, retries or secret logging.
import { hostname } from "node:os";
import { lstatSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import postgres from "postgres";

function requireOk(ok) {
  if (!ok) throw Error("blocked");
}
function protectedFile(name, secret = false) {
  const path = "/etc/karrierenmin/" + name;
  const st = lstatSync(path);
  requireOk(st.isFile() && st.uid === 0 && !(st.mode & (secret ? 0o027 : 0o022)));
  return readFileSync(path, "utf8").trim();
}

export async function tick(state, token, send, now = Date.now()) {
  const age = now - Number(state.observed_ms);
  requireOk(
    state.visible === true &&
      state.definitions === 1 &&
      state.expected === 1 &&
      state.legacy === 0 &&
      state.overlaps === 0 &&
      state.busy === false &&
      state.paused === false &&
      age >= 0 &&
      age <= 60000,
  );
  const secret = token();
  requireOk(secret && !/\s/.test(secret));
  const res = await send("https://karrierenmin.no/api/public/jobs/career-material", {
    method: "POST",
    redirect: "error",
    headers: { Authorization: "Bearer " + secret },
    signal: AbortSignal.timeout(180000),
  });
  requireOk(res.ok);
  const result = await res.json();
  requireOk(
    result.ok === true &&
      result.summary &&
      !result.summary.skipped &&
      result.summary.pausedNow === null &&
      [null, "time_budget"].includes(result.summary.stoppedBy),
  );
}

async function main() {
  const directory = lstatSync("/etc/karrierenmin");
  requireOk(directory.isDirectory() && directory.uid === 0 && !(directory.mode & 0o022));
  requireOk(process.getuid() !== 0 && protectedFile("role") === "Prod");
  const permit = JSON.parse(protectedFile("career-approved.json"));
  requireOk(
    permit.enabled === true &&
      permit.host === hostname() &&
      permit.uid === process.getuid() &&
      permit.commit ===
        execFileSync("/usr/bin/git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  );
  requireOk(!Object.keys(process.env).some((k) => k.startsWith("PG")));
  const url = new URL(protectedFile("career-observer-url", true));
  requireOk(
    url.protocol === "postgresql:" &&
      url.host === permit.endpoint &&
      url.pathname === permit.database &&
      !url.search &&
      !url.hash,
  );
  const client = postgres(url.href, {
    ssl: "verify-full",
    max: 1,
    connect_timeout: 5,
    onnotice: () => {},
  });
  let state;
  try {
    state = await client.begin("read only", async (tx) => {
      await tx.unsafe("SET LOCAL statement_timeout='5s'");
      return (
        await tx.unsafe(readFileSync(new URL("./read-career-cutover.sql", import.meta.url), "utf8"))
      )[0];
    });
  } finally {
    await client.end();
  }
  await tick(state, () => protectedFile("career-token", true), fetch);
  console.log(new Date().toISOString(), "career tick confirmed");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error(
      new Date().toISOString(),
      "career tick blocked or unconfirmed; inspect before retry",
    );
    process.exitCode = 1;
  });
}
