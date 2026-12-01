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
const execute = (sql) => {
  const result = spawnSync(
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
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: sql, encoding: "utf8" },
  );
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  process.stdout.write(
    output
      .split("\n")
      .filter((l) => /PASS|ERROR|ROLLBACK/.test(l))
      .join("\n") + "\n",
  );
  if (result.status !== 0) throw new Error(`local_sql_failed:${result.status}`);
};

if (process.argv.includes("--reset-package-tables")) {
  // Deliberately limited to this task's disposable local container and new package objects.
  execute(`BEGIN;
    DO $$ DECLARE r record; BEGIN
      FOR r IN SELECT p.oid::regprocedure::text AS name FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname LIKE 'application_package_%'
      LOOP EXECUTE 'DROP FUNCTION IF EXISTS '||r.name||' CASCADE'; END LOOP;
    END $$;
    DROP TABLE IF EXISTS public.application_package_fact_receipts,public.application_package_artifacts,
      public.application_package_runs,public.application_package_commands,public.application_package_revisions,public.application_packages CASCADE;
    DELETE FROM ai.model_profiles WHERE task_key LIKE 'application_package_%';
    ${["0013_application_packages.sql", "0014_application_package_dialog.sql", "0015_application_package_review_headroom.sql", "0016_application_package_fact_selection.sql"].map((file) => readFileSync(new URL("../../drizzle/migrations/" + file, import.meta.url), "utf8")).join("\n")}
    COMMIT;`);
}
execute(readFileSync(new URL("./application-package-storage-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-queue-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-fact-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-document-tests.sql", import.meta.url), "utf8"));
