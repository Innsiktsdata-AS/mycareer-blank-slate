// No database URL or existing cluster accepted. Unix socket in a private directory.
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import postgres from "postgres";
import { fingerprint, release, tag, recordReceipt, exportReceipt } from "./km02a-release.mjs";
import { cloudStatement } from "./lovable-release.mjs";
import { sha256 } from "./migration-gate.mjs";

const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const read = (f) => readFileSync(f, "utf8");
const root = mkdtempSync("/tmp/km02a-");
const data = root + "/db";
const port = 53434;
const sql = postgres({
  host: root,
  port,
  database: "postgres",
  username: "km_test",
  ssl: false,
  max: 4,
  onnotice: () => {},
});
const migration = read("drizzle/migrations/" + tag + ".sql");
const acl = read("scripts/activation/read-email-security-contract.sql");
const baseline = JSON.parse(read("scripts/activation/migration-baseline.json"));
const commit = run("git", "rev-parse", "HEAD");
let started = false;
try {
  run("initdb", "-D", data, "-U", "km_test", "-A", "trust", "--no-locale", "-E", "UTF8");
  run(
    "pg_ctl",
    "-D",
    data,
    "-l",
    root + "/log",
    "-o",
    "-h '' -k " + root + " -p " + port,
    "-w",
    "start",
  );
  started = true;
  await sql.unsafe(read("scripts/activation/email-fixture.sql"));
  // Only the three current function definitions, never execute historical migrations.
  for (const [file, name, bodyHash] of [
    [
      "supabase/migrations/20260910184006_0a1088e0-5a08-4f81-b57f-1b54aed7223f.sql",
      "inbound_email_claim_delivery",
      "2e89e182479dcb7c8d7cffa2c7dbc517",
    ],
    [
      "supabase/migrations/20260910183624_fa4b1823-7f3b-4cb9-9541-8056c290c395.sql",
      "inbound_email_finalize_delivery",
      "ea3d9e958509c373bfc7162d3562fe2e",
    ],
    [
      "drizzle/migrations/0001_career_material_background_attachments.sql",
      "career_material_register_attachments",
      "b73b2686e412349701c40f97ae9caa00",
    ],
  ]) {
    const source = read(file);
    const start = source.indexOf("CREATE OR REPLACE FUNCTION public." + name + "(");
    assert(start >= 0);
    await sql.unsafe(source.slice(start, source.indexOf("$$;", start) + 3));
    const [fn] =
      await sql`select oid::regprocedure::text sig,md5(prosrc) h from pg_proc where proname=${name}`;
    assert.equal(fn.h, bodyHash, name);
    await sql.unsafe(
      "REVOKE ALL ON FUNCTION " +
        fn.sig +
        " FROM PUBLIC; GRANT EXECUTE ON FUNCTION " +
        fn.sig +
        " TO service_role",
    );
  }
  await sql`insert into drizzle.__drizzle_migrations ${sql(baseline.drizzle.map((x) => ({ hash: x.hash, created_at: x.when })))}`;
  await sql`insert into supabase_migrations.schema_migrations ${sql(baseline.supabase_versions.map((version) => ({ version })))}`;
  assert.equal((await sql.unsafe(acl)).length, 52);
  await sql.unsafe(
    "create schema cron; create table cron.job(jobid int, active boolean,schedule text, username text,database text,command text)",
  );
  await sql.unsafe(
    "create table public.career_material_worker_state(id smallint PRIMARY KEY,lease_owner text,lease_expires_at timestamptz,paused_reason text,last_run_at timestamptz)",
  );
  await sql.unsafe(`
    create role km_career_observer login;
    alter table cron.job enable row level security;
    alter table public.career_material_worker_state enable row level security;
    create policy own_jobs on cron.job using (username=current_user);
    create policy admin_only on public.career_material_worker_state using(false);
  `);
  const cutover = () =>
    sql.begin("read only", async (tx) => {
      await tx.unsafe("set local row_security=off");
      return (await tx.unsafe(read("scripts/activation/read-career-preflight.sql")))[0];
    });
  await sql`insert into public.career_material_worker_state values(1,'synthetic',now()+interval '150 seconds',null,now())`;
  assert.equal((await cutover()).busy, true);
  await sql`update public.career_material_worker_state set lease_owner=null,paused_reason='configuration'`;
  assert.equal((await cutover()).paused, true);
  await sql`update public.career_material_worker_state set paused_reason=null,last_run_at=now()-interval '6 minutes'`;
  const before = await fingerprint(sql);
  let after;
  await assert.rejects(
    sql.begin(async (tx) => {
      await tx.unsafe(migration);
      await tx.unsafe(read("scripts/activation/install-direct-observer.sql"));
      after = await fingerprint(tx);
      throw Error("dry rollback");
    }),
    /dry rollback/,
  );
  const m = { tag, hash: sha256(migration), commit, before, after };
  const apply = (overrides = {}) => release(sql, { ...m, ...overrides }, commit);
  const runtime = async () => (await sql.unsafe(read("scripts/activation/read-executor.sql")))[0];
  const evidence = { migrationRole: "km_test", cronHash: (await runtime()).cron_hash };
  await sql`insert into cron.job values(1,true,'*/5 * * * *','test','test','career-material')`;
  assert.equal((await cutover()).legacy, 1);
  await assert.rejects(
    release(sql, m, commit, { ...evidence, cronHash: (await runtime()).cron_hash }),
    /runtime-drift/,
  );
  // Exercise the hosted statement on the same private cluster and roll it back.
  let cloudAfter;
  await assert.rejects(
    sql.begin(async (tx) => {
      await tx.unsafe(migration);
      cloudAfter = await fingerprint(tx);
      throw Error("cloud-rehearsal");
    }),
    /cloud-rehearsal/,
  );
  const cloud = {
    ...m,
    project: "4cf3d398-92d8-4618-910c-9be52ac97cf5",
    scheduler: "lovable-cloud",
    after: cloudAfter,
  };
  const ce = { ...evidence, cronHash: (await runtime()).cron_hash };
  const hosted = (manifest = cloud) => cloudStatement(manifest, ce, Date.now() + 60000);
  await assert.rejects(sql.unsafe(cloudStatement(cloud, ce, 1)), /expired/);
  await sql`update public.career_material_worker_state set last_run_at=null`;
  await assert.rejects(sql.unsafe(hosted()), /runtime, worker/);
  await sql`update public.career_material_worker_state set last_run_at=now()`;
  await assert.rejects(
    sql.unsafe(hosted({ ...cloud, after: "f".repeat(64) })),
    /postflight failed/,
  );
  await assert.rejects(
    sql.begin(async (tx) => {
      await tx.unsafe(hosted());
      await tx.unsafe(hosted());
      assert.equal((await tx`select count(*)::int n from drizzle.km_release_receipts`)[0].n, 1);
      assert.equal((await tx`select count(*)::int n from drizzle.__drizzle_migrations`)[0].n, 26);
      assert.equal((await tx`select count(*)::int n from cron.job where active`)[0].n, 1);
      throw Error("cloud-revert");
    }),
    /cloud-revert/,
  );
  await sql`update public.career_material_worker_state set last_run_at=now()-interval '6 minutes'`;
  console.log("PASS hosted rollback, expiry, stale worker, replay and unchanged cloud cron");
  await sql`update cron.job set active=false`;
  const drained = await cutover();
  assert.equal(drained.expected, 1);
  assert.equal(drained.legacy, 0);
  assert.equal(drained.recent, false);
  assert.equal(drained.busy, false);
  await assert.rejects(release(sql, m, commit, evidence), /runtime-drift/);
  await sql`update public.career_material_worker_state set last_run_at=now()`;
  await assert.rejects(apply(), /career-not-quiet/);
  await sql`update public.career_material_worker_state set last_run_at=null`;
  evidence.cronHash = (await runtime()).cron_hash;
  console.log("PASS real SQL detects overlapping schedule and inactive schedule drift");
  await sql`insert into job_leads(user_id) values(${randomUUID()})`;
  await assert.rejects(
    release(sql, m, commit, evidence),
    (e) => e.cause?.code === "23503" || e.code === "23503",
  );
  assert.equal((await sql`select count(*)::int n from job_leads`)[0].n, 1);
  await sql`delete from job_leads`;
  await assert.rejects(apply({ hash: "bad" }), /manifest/);
  await assert.rejects(apply({ commit: "bad" }), /commit/);
  await assert.rejects(apply({ before: "bad" }), /schema/);
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(340025)`;
    await assert.rejects(apply(), /busy/);
  });
  await assert.rejects(apply({ after: "bad" }), /post-schema/);
  assert.equal(await fingerprint(sql), before);
  assert.equal((await sql.unsafe(acl)).length, 52);
  await sql.unsafe(
    "CREATE ROLE indirect; GRANT UPDATE (verified_at) ON email_job_sources TO indirect; GRANT indirect TO authenticated",
  );
  await assert.rejects(
    apply({ before: await fingerprint(sql) }),
    /effective privileges|Failed query/,
  );
  await sql.unsafe(
    "REVOKE indirect FROM authenticated; REVOKE UPDATE(verified_at) ON email_job_sources FROM indirect",
  );
  await sql.unsafe("GRANT UPDATE(verified_at) ON email_job_sources TO PUBLIC");
  await sql.unsafe("GRANT SELECT(command) ON cron.job TO km_career_observer");
  await assert.rejects(apply({ before: await fingerprint(sql) }), (err) =>
    /dedicated restricted role/.test(err.cause?.message ?? err.message),
  );
  await sql.unsafe("REVOKE SELECT(command) ON cron.job FROM km_career_observer");
  await sql.unsafe("GRANT SELECT ON cron.job TO PUBLIC");
  const restricted = async () =>
    assert.rejects(apply({ before: await fingerprint(sql) }), (err) =>
      /dedicated restricted role/.test(err.cause?.message ?? err.message),
    );
  await sql.unsafe("ALTER TABLE cron.job DISABLE ROW LEVEL SECURITY");
  await restricted();
  await sql.unsafe("ALTER TABLE cron.job ENABLE ROW LEVEL SECURITY");
  await sql.unsafe("UPDATE cron.job SET username='km_career_observer'");
  await restricted();
  await sql.unsafe("UPDATE cron.job SET username='test'");
  await sql.unsafe("GRANT USAGE ON SCHEMA cron TO km_career_observer");
  await restricted();
  await sql.unsafe("REVOKE USAGE ON SCHEMA cron FROM km_career_observer");
  await sql.unsafe("CREATE POLICY open_jobs ON cron.job FOR SELECT USING (true)");
  await restricted();
  await sql.unsafe("DROP POLICY open_jobs ON cron.job");
  await sql.unsafe("GRANT SELECT ON cron.job TO km_career_observer");
  await restricted();
  await sql.unsafe("REVOKE SELECT ON cron.job FROM km_career_observer");
  const receipt = await release(sql, { ...m, before: await fingerprint(sql) }, commit, evidence);
  const observerQuery = read("scripts/activation/read-career-cutover.sql");
  const observe = (query = observerQuery) =>
    sql.begin("read only", async (tx) => {
      await tx.unsafe("SET LOCAL ROLE km_career_observer");
      return (await tx.unsafe(query))[0];
    });
  assert.deepEqual({ ...(await observe()), observed_ms: null }, { ...drained, observed_ms: null });
  for (const query of [
    "select command from cron.job",
    "select * from public.career_material_worker_state",
  ]) {
    await assert.rejects(observe(query), { code: "42501" });
  }
  for (const role of ["anon", "authenticated", "service_role", "sandbox_exec"]) {
    await assert.rejects(
      sql.begin(async (tx) => {
        await tx.unsafe("SET LOCAL ROLE " + role);
        await tx.unsafe(observerQuery);
      }),
      { code: "42501" },
    );
  }
  await sql`update cron.job set active=true`;
  assert.equal((await observe()).legacy, 1);
  await sql`update cron.job set active=false`;
  await assert.rejects(
    sql.begin(async (tx) => {
      await tx.unsafe(
        "ALTER TABLE public.career_material_worker_state OWNER TO km_career_observer; ALTER TABLE public.career_material_worker_state FORCE ROW LEVEL SECURITY; ALTER FUNCTION km_ops.career_status() OWNER TO km_career_observer; GRANT USAGE ON SCHEMA cron TO km_career_observer; GRANT SELECT ON cron.job TO km_career_observer",
      );
      await tx.unsafe(observerQuery);
    }),
    { code: "42501", message: /row-level security/ },
  );
  console.log("PASS observer aggregate under RLS, raw data denied, incomplete definer blocked");
  assert.equal(receipt.status, "applied");
  assert.throws(() => exportReceipt(root + "/absent", receipt), { code: "ENOENT" });
  assert.equal((await sql`select count(*)::int n from drizzle.km_release_receipts`)[0].n, 1);

  const restarted = postgres({
    host: root,
    port,
    database: "postgres",
    username: "km_test",
    ssl: false,
    onnotice: () => {},
  });
  try {
    const replay = await release(restarted, m, commit);
    assert.equal(replay.status, "already-applied");
    assert.equal(replay.at, receipt.at);
    assert.deepEqual(JSON.parse(read(exportReceipt(root, replay))), receipt);
    assert.deepEqual(JSON.parse(read(exportReceipt(root, replay))), receipt);
    assert.throws(() => recordReceipt(root, receipt), { code: "EEXIST" });
    await assert.rejects(apply({ commit: "0".repeat(40) }), /commit/);
    await sql`update drizzle.km_release_receipts set revision='unexpected'`;
    await assert.rejects(apply(), /receipt-drift/);
    await sql`update drizzle.km_release_receipts set revision=${commit}`;
  } finally {
    await restarted.end();
  }
  assert.equal((await sql.unsafe(acl)).length, 0);
  console.log(
    "PASS manifest, drift, lock, rollback, inherited and column ACL, retry, duplicate, 52 -> 0",
  );
  await sql.unsafe("ALTER ROLE authenticated BYPASSRLS");
  await assert.rejects(apply(), /role-drift/);
  await sql.unsafe("ALTER ROLE authenticated NOBYPASSRLS");
  for (const script of [
    "scripts/application-package-worker-client.mjs",
    "scripts/activation/km02a-release.mjs",
  ]) {
    assert.throws(
      () => execFileSync(process.execPath, [script], { env: { KM_ROLE: "Worker" }, stdio: "pipe" }),
      (err) => err.status === 1 && /prod_executor_required|KM-02A blocked/.test(String(err.stderr)),
    );
  }
  console.log("PASS receipt, overwrite denial, role drift, Worker execution guards");
  const tables = [
    "email_job_sources",
    "imported_job_emails",
    "inbound_email_deliveries",
    "inbound_email_delivery_attempts",
  ];
  const users = [randomUUID(), randomUUID()];
  const as = (role, id, fn) =>
    sql.begin(async (tx) => {
      await tx.unsafe("SET LOCAL ROLE " + role);
      await tx`select set_config('request.jwt.claim.sub',${id},true)`;
      return fn(tx);
    });
  for (const [i, id] of users.entries()) {
    await sql`insert into auth.users values(${id})`;
    await as("service_role", id, async (tx) => {
      const token = (i ? "b" : "a").repeat(32);
      const [source] =
        await tx`insert into email_job_sources(user_id,source_system,intake_mode,inbound_alias_token) values(${id},'other','forwarding',${token}) returning id`;
      const claim = async () =>
        (
          await tx`select * from inbound_email_claim_delivery(${id},${source.id},${token},'resend','test')`
        )[0];
      const c = await claim();
      assert.equal(c.status, "claimed");
      assert.equal((await claim()).status, "in_progress");
      assert.equal(
        (
          await tx`select * from inbound_email_finalize_delivery(${c.delivery_id},'stale','accepted')`
        )[0].status,
        "lease_lost",
      );
      const [mail] =
        await tx`insert into imported_job_emails(user_id,email_job_source_id,source_system,intake_mode,provider_message_id) values(${id},${source.id},'other','forwarding','test') returning id`;
      assert.equal(
        (
          await tx`select * from inbound_email_finalize_delivery(${c.delivery_id},${c.claim_token},'accepted',null,${mail.id})`
        )[0].status,
        "finalized",
      );
      assert.equal((await claim()).status, "duplicate");
      await tx`update email_job_sources set is_active=false,inbound_alias_token=${(i ? "c" : "d").repeat(32)} where id=${source.id}`;
      assert.equal(
        (await tx`select id from email_job_sources where inbound_alias_token=${token}`).length,
        0,
      );
    });
  }
  const denied = (promise) => assert.rejects(promise, { code: "42501" });
  for (const id of users) {
    for (const t of tables) {
      const rows = await as("authenticated", id, (tx) => tx`select user_id from ${tx(t)}`);
      assert.deepEqual(
        rows.map((x) => x.user_id),
        [id],
      );
      await denied(as("anon", id, (tx) => tx`select * from ${tx(t)}`));
      for (const role of ["anon", "authenticated", "sandbox_exec"]) {
        await denied(as(role, id, (tx) => tx`insert into ${tx(t)} default values`));
        await denied(as(role, id, (tx) => tx`delete from ${tx(t)}`));
        for (const target of users)
          await denied(
            as(role, id, (tx) => tx`update ${tx(t)} set user_id=${id} where user_id=${target}`),
          );
      }
    }
    await denied(
      as(
        "authenticated",
        id,
        (tx) => tx`update email_job_sources set verified_at=now(),is_active=true`,
      ),
    );
    await denied(
      as(
        "authenticated",
        id,
        (tx) => tx`select * from inbound_email_claim_delivery(${id},${id},'x','resend','test')`,
      ),
    );
  }
  await denied(
    as(
      "authenticated",
      users[0],
      (tx) => tx`update inbound_email_deliveries set outcome='accepted'`,
    ),
  );
  await denied(
    as("authenticated", users[0], (tx) => tx`update imported_job_emails set lead_count=999`),
  );
  await denied(
    as(
      "authenticated",
      users[0],
      (tx) => tx`update inbound_email_delivery_attempts set attempt_number=999`,
    ),
  );
  const connection = randomUUID();
  await sql`insert into email_connections values(${connection},${users[0]})`;
  await sql`insert into email_job_sources(user_id,source_system,intake_mode,email_connection_id) values(${users[0]},'other','mailbox',${connection})`;
  await denied(
    as("authenticated", users[0], (tx) => tx`delete from email_connections where id=${connection}`),
  );
  await as(
    "service_role",
    users[0],
    (tx) => tx`delete from email_connections where id=${connection}`,
  );
  assert.equal(
    (await sql`select id from email_job_sources where email_connection_id=${connection}`).length,
    0,
  );
  const create = (letter) =>
    as(
      "service_role",
      users[0],
      (tx) =>
        tx`insert into email_job_sources(user_id,source_system,intake_mode,inbound_alias_token) values(${users[0]},'other','career_material',${letter.repeat(32)})`,
    );
  const results = await Promise.allSettled([create("e"), create("f")]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.find((x) => x.status === "rejected").reason.code, "23505");
  // Both accounts own a full chain. Retention must unlink only the import.
  for (const id of users) {
    await sql`insert into email_connections values(${randomUUID()},${id})`;
    const [lead] = await sql`insert into job_leads(user_id,imported_job_email_id)
      select user_id,id from imported_job_emails where user_id=${id} returning id`;
    await sql`insert into documentation_packages values(${lead.id})`;
    await sql`insert into job_match_evaluations values(${lead.id})`;
    await sql`insert into ai_integrations(user_id,email_job_source_id)
      select user_id,id from email_job_sources where user_id=${id} and intake_mode='forwarding'`;
    const [doc] = await sql`insert into documents(user_id) values(${id}) returning id`;
    await sql`insert into career_material_intakes(user_id,document_id,inbound_delivery_id)
      select user_id,${doc.id},id from inbound_email_deliveries where user_id=${id}`;
    await sql`insert into career_material_attachments(user_id,document_id,inbound_delivery_id,parent_intake_id,intake_id)
      select user_id,document_id,inbound_delivery_id,id,id from career_material_intakes where user_id=${id}`;
  }
  await sql`update imported_job_emails set retain_until=now()-interval '1 day' where user_id=${users[0]}`;
  await sql`delete from imported_job_emails where retain_until < now()`;
  for (const t of ["job_leads", "inbound_email_deliveries"]) {
    const links = await sql`select user_id,imported_job_email_id from ${sql(t)}`;
    assert.equal(links.length, 2);
    assert.equal(links.find((r) => r.user_id === users[0]).imported_job_email_id, null);
    assert.ok(links.find((r) => r.user_id === users[1]).imported_job_email_id);
  }
  await sql`delete from auth.users where id=${users[0]}`;
  tables.push(
    "email_connections",
    "job_leads",
    "documents",
    "career_material_attachments",
    "career_material_intakes",
    "ai_integrations",
  );
  for (const t of tables)
    assert.deepEqual(
      (await sql`select user_id from ${sql(t)}`).map((x) => x.user_id),
      [users[1]],
    );
  await sql`delete from auth.users where id=${users[1]}`;
  for (const t of [...tables, "job_match_evaluations"])
    assert.equal((await sql`select * from ${sql(t)}`).length, 0, t);
  assert.equal(
    (await sql`select * from documentation_packages where job_lead_id is null`).length,
    2,
  );
  console.log(
    "PASS retention and account deletion with and without retained mail, linked packages and attachments",
  );
  console.log(
    "PASS A/B, anon, authenticated, sandbox, service, RPC idempotency, rotation, concurrent alias, cascade",
  );
} finally {
  await sql.end({ timeout: 2 });
  if (started) run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop");
  rmSync(root, { recursive: true, force: true });
}
