import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
const folder = process.env.KARRIERENMIN_PACKAGE_TEST_DIR;
if (!folder) throw new Error("private_test_folder_required");
const runtime = JSON.parse(readFileSync(folder + "/local-runtime.json", "utf8"));
if (runtime.API_URL !== "http://127.0.0.1:55321") throw new Error("isolated_local_api_required");
const settings = JSON.parse(readFileSync(folder + "/package-runtime.json", "utf8"));
const soffice =
  process.env.APPLICATION_PACKAGE_SOFFICE ?? "/Applications/LibreOffice.app/Contents/MacOS/soffice";
const pdfinfo = process.env.APPLICATION_PACKAGE_PDFINFO ?? "/opt/homebrew/bin/pdfinfo";
if (!existsSync(soffice) || !existsSync(pdfinfo))
  throw new Error("install_libreoffice_and_poppler_or_supply_binary_paths");
const child = spawn(process.execPath, ["scripts/application-package-renderer.mjs"], {
  env: {
    ...process.env,
    ...settings,
    APPLICATION_PACKAGE_RENDERER_PORT: "55331",
    APPLICATION_PACKAGE_SOFFICE: soffice,
    APPLICATION_PACKAGE_PDFINFO: pdfinfo,
  },
  stdio: "inherit",
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
