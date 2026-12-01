import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
const folder = resolve(
  process.env.KARRIERENMIN_PACKAGE_TEST_DIR ??
    join(homedir(), ".codex/test-envs/karrierenmin-soknadspakke-2026-12-01"),
);
const container = readFileSync(join(folder, "database-container"), "utf8").trim();
if (!/^supabase_db_[a-z0-9_-]+$/.test(container)) throw new Error("local_database_required");
const inspected = spawnSync(
  "docker",
  ["inspect", container, "--format", '{{index .Config.Labels "com.supabase.cli.workdir"}}'],
  { encoding: "utf8" },
);
if (inspected.status !== 0 || inspected.stdout.trim() !== folder)
  throw new Error("isolated_database_required");
const db = "karrierenmin_package_audit_" + Date.now();
function run(database, sql) {
  const r = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      database,
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: sql, encoding: "utf8" },
  );
  const output = (r.stdout ?? "") + (r.stderr ?? "");
  if (r.status !== 0) throw new Error(output);
  return output;
}
try {
  run("postgres", `CREATE DATABASE ${db};`);
  run(
    db,
    `CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$; GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;`,
  );
  run(
    db,
    readFileSync(
      new URL("../../tests/fixtures/application-package-legacy-schema.sql", import.meta.url),
      "utf8",
    ),
  );
  for (const migration of [
    "0013_application_packages.sql",
    "0014_application_package_dialog.sql",
    "0015_application_package_review_headroom.sql",
    "0016_application_package_fact_selection.sql",
  ]) {
    run(
      db,
      "BEGIN;" +
        readFileSync(new URL("../../drizzle/migrations/" + migration, import.meta.url), "utf8") +
        "COMMIT;",
    );
  }
  for (const name of ["storage", "queue", "fact", "document"]) {
    const output = run(
      db,
      readFileSync(
        new URL("./application-package-" + name + "-tests.sql", import.meta.url),
        "utf8",
      ),
    );
    console.log(
      output
        .split("\n")
        .filter((l) => l.includes("PASS"))
        .join("\n"),
    );
  }
  console.log("PASS: clean migration applied transactionally against fresh legacy-schema fixture.");
} finally {
  run("postgres", `DROP DATABASE IF EXISTS ${db};`);
}
