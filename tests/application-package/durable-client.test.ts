import { test, expect } from "vitest";
import { createServer } from "node:https";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { fixture, syntheticModel } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test("persistent HTTPS client drains isolated queue without a browser and resumes after restart", async () => {
  const f = await fixture();
  let view = await executePackageCommand(f.db, f.userId, {
    command: "createOrResumePackage",
    applicationId: f.appId,
  });
  view = await executePackageCommand(f.db, f.userId, {
    command: "saveIntake",
    packageId: view.id,
    expectedVersion: view.version,
    intake: f.intake,
    startAnalysis: true,
  });
  const dir = mkdtempSync(join(tmpdir(), "km-worker-check-"));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      join(dir, "key.pem"),
      "-out",
      join(dir, "cert.pem"),
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "ignore" },
  );
  writeFileSync(join(dir, "secret"), "isolated-test-worker-secret", { mode: 0o600 });
  const model = syntheticModel();
  let worked = 0;
  let active = 0;
  let maxActive = 0;
  const server = createServer(
    { key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) },
    async (req, res) => {
      if (
        req.url !== "/api/internal/application-package-worker" ||
        req.headers["x-worker-secret"] !== "isolated-test-worker-secret"
      ) {
        res.writeHead(401).end();
        return;
      }
      active++;
      maxActive = Math.max(maxActive, active);
      try {
        const result = await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, model);
        if (result.worked) worked++;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(result));
      } catch {
        res.writeHead(500).end("{}");
      } finally {
        active--;
      }
    },
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("no port");
  const start = () =>
    spawn(process.execPath, ["scripts/application-package-worker-client.mjs"], {
      env: {
        ...process.env,
        APPLICATION_PACKAGE_APP_URL: `https://127.0.0.1:${address.port}`,
        APPLICATION_PACKAGE_WORKER_SECRET_FILE: join(dir, "secret"),
        APPLICATION_PACKAGE_CLIENT_ENABLED: "true",
        NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"),
      },
      stdio: "ignore",
    });
  let child = start();
  const waitFor = async (predicate: () => boolean) => {
    const deadline = Date.now() + 90000;
    while (!predicate()) {
      if (Date.now() > deadline) throw Error("worker_progress_timeout");
      await new Promise((r) => setTimeout(r, 250));
      view = await packageView(f.db, await ownPackage(f.db, view.id, f.userId));
    }
  };
  try {
    await waitFor(() => view.status === "requires_input");
    expect(worked).toBeGreaterThan(0);
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    await exited;
    view = await executePackageCommand(f.db, f.userId, {
      command: "submitAnswers",
      packageId: view.id,
      expectedVersion: view.version,
      selectedFactIds: view.selectedFactIds,
      answers: view.questions.map((q) => ({
        key: q.key,
        text: "Jeg ønsker kundesamarbeid.",
        disposition: "answered",
      })),
    });
    view = await executePackageCommand(f.db, f.userId, {
      command: "generateCv",
      packageId: view.id,
      expectedVersion: view.version,
    });
    child = start();
    await waitFor(() => view.cv?.assessed === true);
    expect(view.cv?.issues).toEqual([]);
    expect(maxActive).toBe(1);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      await exited;
    }
    server.close();
    await once(server, "close");
    rmSync(dir, { recursive: true, force: true });
  }
}, 240000);
