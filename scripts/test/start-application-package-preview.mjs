import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
const folder = process.env.KARRIERENMIN_PACKAGE_TEST_DIR;
if (!folder) throw new Error("private_test_folder_required");
const runtime = JSON.parse(readFileSync(folder + "/local-runtime.json", "utf8"));
if (runtime.API_URL !== "http://127.0.0.1:55321") throw new Error("isolated_local_api_required");
const port = Number(process.env.KARRIERENMIN_PREVIEW_PORT ?? 55341);
if (![55340, 55341].includes(port)) throw new Error("isolated_preview_port_required");
const settings = JSON.parse(readFileSync(folder + "/package-runtime.json", "utf8"));
const env = {
  ...process.env,
  ...settings,
  SUPABASE_URL: runtime.API_URL,
  SUPABASE_SERVICE_ROLE_KEY: runtime.SERVICE_ROLE_KEY,
  SUPABASE_PUBLISHABLE_KEY: runtime.ANON_KEY,
  VITE_SUPABASE_URL: runtime.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: runtime.ANON_KEY,
  ANTHROPIC_API_KEY:
    process.env.RUN_PACKAGE_REAL_AI === "1" && existsSync(folder + "/anthropic-test-key")
      ? readFileSync(folder + "/anthropic-test-key", "utf8").trim()
      : "",
  APPLICATION_PACKAGE_ENABLED: "true",
  APPLICATION_PACKAGE_PREVIEW_MODE: "true",
  APPLICATION_PACKAGE_WORKER_BASE_URL: `http://127.0.0.1:${port}`,
};
const child = spawn(
  "node",
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  { env, stdio: "inherit" },
);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
