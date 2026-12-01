import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, statfsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";

const folder = resolve(
  process.env.KARRIERENMIN_PACKAGE_TEST_DIR ??
    join(homedir(), ".codex/test-envs/karrierenmin-soknadspakke-2026-12-01"),
);
const project = "karrierenmin-soknadspakke-2026-12-01";

mkdirSync(folder, { recursive: true, mode: 0o700 });
const disk = statfsSync(folder);
if (disk.bavail * disk.bsize < 2 * 1024 ** 3)
  throw new Error(
    "Local Supabase and Word renderer require at least 2 GiB free for startup; a fresh Docker image download needs additional space. Free space and retry; no user files are deleted.",
  );
const run = (cmd, args, input) =>
  execFileSync(cmd, args, {
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
const config = join(folder, "supabase/config.toml");
if (!existsSync(config)) {
  run("supabase", ["init", "--workdir", folder]);
  const text = readFileSync(config, "utf8")
    .replace(/^project_id = .*$/m, `project_id = "${project}"`)
    .replaceAll("5432", "5532")
    .replace(
      'schemas = ["public", "graphql_public"]',
      'schemas = ["public", "graphql_public", "ai"]',
    )
    .replaceAll("http://127.0.0.1:3000", "http://127.0.0.1:55341");
  writeFileSync(config, text);
}
const text = readFileSync(config, "utf8");
if (
  !text.includes(`project_id = "${project}"`) ||
  !text.includes("port = 55321") ||
  !text.includes("port = 55322")
)
  throw new Error("isolated_test_configuration_required");
mkdirSync(join(folder, "supabase/migrations"), { recursive: true });
writeFileSync(
  join(folder, "supabase/migrations/20261201000000_test_bootstrap.sql"),
  "CREATE SCHEMA IF NOT EXISTS ai;\n",
);
console.log("Starting isolated local Supabase (no hosted project connection).");
run("supabase", [
  "start",
  "--workdir",
  folder,
  "--exclude",
  "studio,realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta",
]);
const containers = run("docker", [
  "ps",
  "--filter",
  `label=com.supabase.cli.workdir=${folder}`,
  "--format",
  "{{.Names}}",
])
  .trim()
  .split("\n")
  .filter((name) => name.startsWith("supabase_db_"));
if (containers.length !== 1) throw new Error("unique_local_database_required");
const container = containers[0];
writeFileSync(join(folder, "database-container"), container, { mode: 0o600 });
const runtime = JSON.parse(run("supabase", ["status", "--workdir", folder, "-o", "json"]));
if (runtime.API_URL !== "http://127.0.0.1:55321" || !runtime.SERVICE_ROLE_KEY || !runtime.ANON_KEY)
  throw new Error("unexpected_local_runtime");
writeFileSync(join(folder, "local-runtime.json"), JSON.stringify(runtime), { mode: 0o600 });
const sql = (query) =>
  run(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-XAt",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    query,
  );
if (sql("SELECT to_regclass('public.application_packages') IS NULL;").trim() === "t") {
  const files = [
    "tests/fixtures/application-package-legacy-schema.sql",
    "drizzle/migrations/0013_application_packages.sql",
    "drizzle/migrations/0014_application_package_dialog.sql",
    "drizzle/migrations/0015_application_package_review_headroom.sql",
    "drizzle/migrations/0016_application_package_fact_selection.sql",
  ];
  sql(
    "BEGIN;\n" +
      files.map((f) => readFileSync(f, "utf8")).join("\n") +
      "\nCOMMIT; NOTIFY pgrst, 'reload schema';",
  );
}
// This function-only migration is idempotent and upgrades an existing local fixture.
sql(
  "BEGIN;" +
    readFileSync("drizzle/migrations/0016_application_package_fact_selection.sql", "utf8") +
    "COMMIT; NOTIFY pgrst, 'reload schema';",
);
const settingsFile = join(folder, "package-runtime.json");
if (!existsSync(settingsFile)) {
  writeFileSync(
    settingsFile,
    JSON.stringify({
      SUPABASE_URL: runtime.API_URL,
      SUPABASE_PUBLISHABLE_KEY: runtime.ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: runtime.SERVICE_ROLE_KEY,
      APPLICATION_PACKAGE_ENABLED: "true",
      APPLICATION_PACKAGE_PREVIEW_MODE: "true",
      APPLICATION_PACKAGE_RENDERER_URL: "http://127.0.0.1:55331/render",
      APPLICATION_PACKAGE_RENDERER_SECRET: randomBytes(32).toString("hex"),
      APPLICATION_PACKAGE_WORKER_SECRET: randomBytes(32).toString("hex"),
      APPLICATION_PACKAGE_WORKER_BASE_URL: "http://127.0.0.1:55341",
    }),
    { mode: 0o600 },
  );
}
console.log(
  `Ready: ${folder}. API 55321, database 55322. Credentials stay in private runtime files.`,
);
