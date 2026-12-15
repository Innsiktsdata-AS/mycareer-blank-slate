// Generate one transactional statement on Prod. No network calls or DB credentials.
import { readFileSync, writeFileSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { hostname } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkRepo, sha256 } from "./migration-gate.mjs";
import { approvedInventory } from "./executor-policy.mjs";

const read = (p) => readFileSync(p, "utf8");
const project = "4cf3d398-92d8-4618-910c-9be52ac97cf5";
const tag = "0025_km02a_email_security";
const query = (name) =>
  read("scripts/activation/read-" + name + ".sql")
    .trim()
    .replace(/;$/, "");
function requireOk(ok) {
  if (!ok) throw Error("Invalid hosted release");
}

export function cloudStatement(m, e, expires) {
  const migration = read("drizzle/migrations/" + tag + ".sql");
  const baseline = JSON.parse(read("scripts/activation/migration-baseline.json"));
  const journal = JSON.parse(read("drizzle/migrations/meta/_journal.json")).entries;
  const pending = journal.at(-1);
  requireOk(
    m.project === project &&
      m.scheduler === "lovable-cloud" &&
      m.tag === tag &&
      m.hash === sha256(migration) &&
      /^[a-f0-9]{40}$/.test(m.commit) &&
      [m.before, m.after, e.cronHash].every(
        (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x),
      ) &&
      m.before !== m.after &&
      /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(e.migrationRole) &&
      Number.isSafeInteger(expires) &&
      !migration.includes("$body$") &&
      !migration.includes("$release$"),
  );
  const rows = baseline.drizzle.map((x) => ({ created_at: x.when, hash: x.hash }));
  requireOk(
    checkRepo(".", { drizzle: rows, supabase_versions: baseline.supabase_versions }, [tag]).ok,
  );
  const digest = (rs) => sha256(rs.map((x) => x.created_at + ":" + x.hash).join(","));
  const prefix = digest(rows);
  const full = digest([...rows, { created_at: pending.when, hash: m.hash }]);
  const legacy = sha256([...baseline.supabase_versions].map(String).sort().join(","));
  const ledger = `SELECT encode(sha256(convert_to(string_agg(created_at::text||':'||hash,',' ORDER BY created_at),'UTF8')),'hex') FROM drizzle.__drizzle_migrations`;
  const fp = query("email-fingerprint");
  const guard = `
 IF NOT EXISTS (SELECT FROM (${query("executor")}) x WHERE x.executor='${e.migrationRole}' AND all_visible AND conflicts=1 AND cron_hash='${e.cronHash}')
 OR NOT EXISTS (SELECT FROM (${query("career-preflight")}) x WHERE visible AND definitions=1 AND expected=1 AND legacy=1 AND x.overlaps=0 AND NOT busy AND NOT paused)
 OR NOT EXISTS (SELECT FROM public.career_material_worker_state WHERE id=1 AND last_run_at BETWEEN now()-interval '10 minutes' AND now())
 OR EXISTS (${query("email-rpc")})
 OR EXISTS (SELECT FROM pg_roles WHERE (rolname IN ('anon','authenticated') AND (rolsuper OR rolbypassrls))
 OR (rolname IN ('anon','authenticated','sandbox_exec') AND pg_has_role(oid,'service_role','MEMBER'))
 OR (rolname='service_role' AND NOT rolbypassrls))
 THEN RAISE EXCEPTION 'runtime, worker or RPC drift'; END IF;`;
  return `DO $release$
DECLARE
 body_sql text := $body$${migration}$body$;
 old_digest text;
BEGIN
 SET LOCAL search_path=public,pg_catalog;
 SET LOCAL row_security=off;
 SET LOCAL lock_timeout='3s';
 IF extract(epoch from clock_timestamp())*1000 > ${expires}
 OR NOT pg_try_advisory_xact_lock(340025)
 OR encode(sha256(convert_to(body_sql,'UTF8')),'hex') IS DISTINCT FROM '${m.hash}'
 THEN RAISE EXCEPTION 'expired, locked or modified'; END IF;
 LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE;
 LOCK TABLE supabase_migrations.schema_migrations IN SHARE MODE;
 PERFORM id FROM public.career_material_worker_state WHERE id=1 FOR UPDATE NOWAIT;
 LOCK TABLE public.job_leads,public.email_connections,public.email_job_sources,public.imported_job_emails,public.inbound_email_deliveries,public.inbound_email_delivery_attempts IN ACCESS EXCLUSIVE MODE;
 ${guard}
 IF (SELECT encode(sha256(convert_to(string_agg(version::text,',' ORDER BY version::text COLLATE "C"),'UTF8')),'hex') FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '${legacy}'
 OR EXISTS (SELECT FROM supabase_migrations.schema_migrations WHERE version IS NULL)
 OR EXISTS (SELECT FROM drizzle.__drizzle_migrations WHERE created_at IS NULL OR hash IS NULL)
 THEN RAISE EXCEPTION 'history drift'; END IF;
 old_digest := (${ledger});
 IF old_digest = '${prefix}' AND (${fp}) = '${m.before}' THEN
   EXECUTE body_sql;
   INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES ('${m.hash}',${pending.when});
   INSERT INTO drizzle.km_release_receipts(tag,revision,sql_hash,schema_hash) VALUES ('${tag}','${m.commit}','${m.hash}','${m.after}');
 ELSIF old_digest IS DISTINCT FROM '${full}' THEN RAISE EXCEPTION 'baseline drift'; END IF;
 ${guard}
 IF (${ledger}) IS DISTINCT FROM '${full}' OR (${fp}) IS DISTINCT FROM '${m.after}'
 OR EXISTS (${query("email-security-contract")})
 OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') AND has_table_privilege(oid,'public.email_connections','DELETE,TRUNCATE'))
 OR NOT EXISTS (SELECT FROM drizzle.km_release_receipts WHERE tag='${tag}' AND revision='${m.commit}' AND sql_hash='${m.hash}' AND schema_hash='${m.after}')
 THEN RAISE EXCEPTION 'postflight failed'; END IF;
END
$release$;`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const auth = (name) => {
    const path = "/etc/karrierenmin/" + name,
      st = lstatSync(path);
    requireOk(st.isFile() && st.uid === 0 && !(st.mode & 0o022));
    return read(path);
  };
  requireOk(hostname() === "Prod.local" && auth("role").trim() === "Prod");
  const bytes = Buffer.from(auth("km02a-approved.json"));
  const m = JSON.parse(bytes);
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  requireOk(
    m.host === hostname() &&
      m.role === "Prod" &&
      m.reviewed === true &&
      m.soleExecutor === true &&
      git("rev-parse", "HEAD") === m.commit &&
      !git("status", "--porcelain"),
  );
  const e = approvedInventory(bytes);
  const sql = cloudStatement(m, e, e.expires);
  const out = "/var/db/karrierenmin/" + sha256(sql) + ".sql";
  writeFileSync(out, sql, { mode: 0o600, flag: "wx" });
  console.log(out);
}
