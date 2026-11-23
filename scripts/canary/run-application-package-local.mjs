import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const container =
  process.env.KARRIERENMIN_TEST_CONTAINER ?? "supabase_db_karrierenmin-soknadspakke-2026-11-23";
if (!/^supabase_db_karrierenmin-soknadspakke-[0-9-]+$/.test(container))
  throw new Error("named_local_test_container_required");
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
    ${readFileSync(new URL("../../drizzle/migrations/0013_application_packages.sql", import.meta.url), "utf8")}
    COMMIT;`);
}
execute(readFileSync(new URL("./application-package-storage-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-queue-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-fact-tests.sql", import.meta.url), "utf8"));

execute(readFileSync(new URL("./application-package-document-tests.sql", import.meta.url), "utf8"));
