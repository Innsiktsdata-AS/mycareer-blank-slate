import { spawn } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const folder =
  process.env.KARRIERENMIN_PACKAGE_TEST_DIR ??
  join(homedir(), ".codex/test-envs/karrierenmin-soknadspakke-2026-12-01");
const env = { ...process.env, KARRIERENMIN_PACKAGE_TEST_DIR: folder };
const run = (args, extra = {}) => {
  const child = spawn(process.execPath, args, { env: { ...env, ...extra }, stdio: "inherit" });
  return {
    child,
    done: new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => resolve(code));
    }),
  };
};
const vitest = [
  "node_modules/vitest/vitest.mjs",
  "run",
  "--config",
  "vitest.application-package.config.ts",
];
const prepared = await run([...vitest, "tests/application-package/dialog-ui-prepare.test.ts"], {
  PREPARE_DIALOG_UI: "1",
}).done;
if (prepared !== 0) process.exit(1);
for (const name of ["browser-worker.stop", "browser-worker.ready"]) {
  const path = join(folder, "artifacts", name);
  if (existsSync(path)) unlinkSync(path);
}
const worker = run([...vitest, "tests/application-package/browser-worker.test.ts"], {
  RUN_PACKAGE_BROWSER_WORKER: "1",
});
let code = 1;
try {
  code = await run([
    "node_modules/playwright/cli.js",
    "test",
    "--config",
    "playwright.package.config.ts",
  ]).done;
} finally {
  worker.child.kill("SIGTERM");
  await worker.done;
}
process.exit(code ?? 1);
