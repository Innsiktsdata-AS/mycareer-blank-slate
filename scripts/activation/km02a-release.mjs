import { validSnapshot } from "./career-cutover.mjs";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { approvedInventory, checkRuntime } from "./executor-policy.mjs";
import { checkRepo, sha256 } from "./migration-gate.mjs";

export const tag = "0025_km02a_email_security";
const read = (f) => readFileSync(f, "utf8");
const query = (tx, name) => tx.unsafe(read("scripts/activation/read-" + name + ".sql"));
function requireGate(ok, code) {
  if (!ok) throw new Error(code);
}
export async function fingerprint(tx) {
  return (await query(tx, "email-fingerprint"))[0].fingerprint;
}

async function quiet(tx, name) {
  const [db] = await query(tx, name);
  requireGate(
    validSnapshot(db, Date.now()) && db.legacy === 0 && !db.busy && !db.paused && !db.recent,
    "career-not-quiet",
  );
}
export async function release(client, manifest, commit, evidence) {
  requireGate(/^[a-f0-9]{40}$/.test(commit) && manifest.commit === commit, "commit");
  const hash = sha256(read("drizzle/migrations/" + tag + ".sql"));
  requireGate(hash === manifest.hash && manifest.tag === tag, "manifest");
  return client.begin(async (tx) => {
    await tx.unsafe(
      "SET LOCAL row_security=off; SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='30s'; SET LOCAL search_path=public,pg_catalog",
    );
    requireGate((await tx`select pg_try_advisory_xact_lock(340025) ok`)[0].ok, "busy");
    if (evidence) {
      checkRuntime((await query(tx, "executor"))[0], evidence);
    } else {
      // The unsigned path exists exclusively for the private test cluster.
      const [local] =
        await tx`select current_user='km_test' and inet_server_addr() is null as isolated`;
      requireGate(local.isolated, "inventory-required");
    }
    await tx.unsafe(
      "LOCK TABLE drizzle.__drizzle_migrations IN SHARE ROW EXCLUSIVE MODE; LOCK TABLE supabase_migrations.schema_migrations IN SHARE MODE; LOCK TABLE public.job_leads,public.email_connections,public.email_job_sources,public.imported_job_emails,public.inbound_email_deliveries,public.inbound_email_delivery_attempts IN ACCESS EXCLUSIVE MODE",
    );
    await quiet(tx, "career-preflight");
    const roles = await tx.unsafe(`select rolname from pg_roles where
     (rolname in ('anon','authenticated') and (rolsuper or rolbypassrls))
     or (rolname in ('anon','authenticated','sandbox_exec') and pg_has_role(oid,'service_role','MEMBER'))
     or (rolname='service_role' and not rolbypassrls)
     `);
    requireGate(roles.length === 0, "role-drift");
    const gate = async (pending) =>
      checkRepo(".", (await query(tx, "migration-ledgers"))[0].snapshot, pending).ok;
    const done = await gate([]);
    requireGate(done || (await gate([tag])), "ledger");
    requireGate((await fingerprint(tx)) === (done ? manifest.after : manifest.before), "schema");
    requireGate(!(await query(tx, "email-rpc")).length, "rpc");
    if (!done) {
      // postgres.js nests Drizzle's transaction in a savepoint on this same connection.
      await migrate(drizzle(Object.assign(tx, { options: client.options })), {
        migrationsFolder: "drizzle/migrations",
      });
    }
    if (!done) await tx.unsafe(read("scripts/activation/install-direct-observer.sql"));
    requireGate(await gate([]), "post-ledger");
    requireGate(!(await query(tx, "email-security-contract")).length, "acl");
    requireGate(!(await query(tx, "email-rpc")).length, "post-rpc");
    const parent = await tx.unsafe(
      `select rolname from pg_roles where rolname in ('anon','authenticated','sandbox_exec') and has_table_privilege(oid,'public.email_connections','DELETE,TRUNCATE')`,
    );
    requireGate(!parent.length, "parent-cascade");
    const drift = await tx.unsafe(`select relname from pg_class cross join pg_roles
    where relnamespace='public'::regnamespace and relname in ('email_job_sources','imported_job_emails','inbound_email_deliveries','inbound_email_delivery_attempts')
    and rolname in ('anon','authenticated','sandbox_exec') and
    ((rolname='sandbox_exec' and (has_any_column_privilege(rolname,pg_class.oid,'SELECT,INSERT,UPDATE,REFERENCES') or has_table_privilege(rolname,pg_class.oid,'DELETE,TRUNCATE,TRIGGER')))
    or (current_setting('server_version_num')::int>=170000 and has_table_privilege(rolname,pg_class.oid,'MAINTAIN')))`);
    requireGate(!drift.length, "indirect-acl");
    const after = await fingerprint(tx);
    requireGate(after === manifest.after, "post-schema");
    if (!done) {
      await tx`insert into drizzle.km_release_receipts(tag,revision,sql_hash,schema_hash)
        values(${tag},${commit},${hash},${after})`;
    }
    const [record] = await tx`select revision,sql_hash,schema_hash,
      to_char(applied_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at
      from drizzle.km_release_receipts where tag=${tag}`;
    requireGate(
      record?.revision === commit && record.sql_hash === hash && record.schema_hash === after,
      "receipt-drift",
    );
    await quiet(tx, "career-cutover");
    if (evidence) checkRuntime((await query(tx, "executor"))[0], evidence);
    return {
      commit,
      tag,
      hash,
      after,
      at: record.at,
      status: done ? "already-applied" : "applied",
    };
  });
}

export function recordReceipt(dir, receipt) {
  const file = join(dir, receipt.commit + "-" + receipt.at.replaceAll(":", "-") + ".json");
  writeFileSync(file, JSON.stringify(receipt), { flag: "wx", mode: 0o400 });
  return file;
}

// A retry can reconstruct the original receipt even after a crash between
// COMMIT and export. Never silently replace a conflicting archive.
export function exportReceipt(dir, receipt) {
  const original = { ...receipt, status: "applied" };
  try {
    return recordReceipt(dir, original);
  } catch (error) {
    const path = join(dir, original.commit + "-" + original.at.replaceAll(":", "-") + ".json");
    if (error.code === "EEXIST" && read(path) === JSON.stringify(original)) return path;
    throw error;
  }
}

async function prod() {
  const role = "/etc/karrierenmin/role";
  requireGate(
    process.env.KM_ROLE === "Prod" &&
      statSync(role).uid === 0 &&
      !(statSync(role).mode & 0o022) &&
      read(role).trim() === "Prod",
    "role",
  );
  const path = "/etc/karrierenmin/km02a-approved.json";
  const st = statSync(path);
  requireGate(st.uid === 0 && !(st.mode & 0o022), "approval");
  const manifestBytes = readFileSync(path);
  const m = JSON.parse(manifestBytes);
  requireGate(!m.scheduler, "direct-only");
  const evidence = approvedInventory(manifestBytes);
  requireGate(
    m.role === "Prod" && m.host === hostname() && m.reviewed === true && m.soleExecutor === true,
    "host",
  );
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  requireGate(!git("status", "--porcelain"), "dirty");
  requireGate(statSync("/var/db/karrierenmin").isDirectory(), "receipt-directory");
  requireGate(!Object.keys(process.env).some((key) => key.startsWith("PG")), "ambiguous-target");
  const url = new URL(process.env.KM_PROD_MIGRATION_URL);
  requireGate(
    url.protocol === "postgresql:" &&
      url.host === m.endpoint &&
      url.pathname === m.database &&
      !url.search &&
      !url.hash,
    "target",
  );
  const client = postgres(url.href, {
    ssl: "verify-full",
    max: 1,
    connect_timeout: 5,
    onnotice: () => {},
  });
  try {
    const receipt = await release(client, m, git("rev-parse", "HEAD"), evidence);
    try {
      exportReceipt("/var/db/karrierenmin", receipt);
    } catch {
      console.error(
        "KM-02A committed. Receipt export failed. Alert Prod and retry the same manifest.",
      );
      process.exitCode = 3;
      return;
    }
    console.log(receipt.status);
  } finally {
    await client.end();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  prod().catch(() => {
    console.error(
      "KM-02A blocked or commit unconfirmed. Reconcile the private ledger before retry.",
    );
    process.exitCode = 1;
  });
}
