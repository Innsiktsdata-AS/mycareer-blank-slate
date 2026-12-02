// Local-only proof (2026-12-02): Drizzle migrator atomicity across statement breakpoints.
// Needs a throwaway local Postgres on 127.0.0.1:55432, database "mig", with the legacy fixture loaded. Never point at production.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import fs from "node:fs";
const url = "postgres://postgres@127.0.0.1:55432/mig";
const P = "/dev-server/drizzle/pending-application-package/";
const dir = "/tmp/migtest/m";
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir + "/meta", { recursive: true });
const entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[] =
  [];
let when = 1796200000000;
const writeJ = () =>
  fs.writeFileSync(
    dir + "/meta/_journal.json",
    JSON.stringify({ version: "7", dialect: "postgresql", entries }),
  );
const add = (tag: string, sql: string) => {
  fs.writeFileSync(`${dir}/${tag}.sql`, sql);
  entries.push({ idx: entries.length, version: "7", when: when++, tag, breakpoints: true });
  writeJ();
};
const drop = () => {
  const e = entries.pop()!;
  fs.rmSync(`${dir}/${e.tag}.sql`);
  writeJ();
};
const q = postgres(url, { max: 1, ssl: false, onnotice: () => {} });
const one = async (s: string) => (await q.unsafe(s))[0];
const run = async () => {
  const c = postgres(url, { max: 1, ssl: false, onnotice: () => {} });
  const t = Date.now();
  try {
    await migrate(drizzle(c), { migrationsFolder: dir });
    return { ok: true, ms: Date.now() - t };
  } catch (e: unknown) {
    return {
      ok: false,
      ms: Date.now() - t,
      msg: String(
        (e as { cause?: { message?: string }; message?: string })?.cause?.message ??
          (e as { message?: string })?.message,
      ).slice(0, 260),
    };
  } finally {
    await c.end();
  }
};
const state = async () =>
  one(
    `select (select count(*)::int from drizzle.__drizzle_migrations) journal_rows, (select count(*)::int from pg_tables where schemaname='public' and tablename like 'application_package%') pkg_tables, (select count(*)::int from pg_tables where schemaname='public' and tablename in ('a','b','x','_lovable_migration_probe_20261202')) stray, (select count(*)::int from information_schema.columns where table_schema='public' and table_name='cv_document_blocks') blocks_cols`,
  );
const log = (n: string, r: unknown, s: unknown) =>
  console.log(n, JSON.stringify(r), JSON.stringify(s));

add("0000_base", "CREATE TABLE public.keep (id integer);");
log("L1 base", await run(), await state());
add(
  "0001_atomic",
  "CREATE TABLE public.a (id integer);\n--> statement-breakpoint\nCREATE TABLE public.b (id integer);\n--> statement-breakpoint\nSELECT 1/0;",
);
log("L2 fail in 3rd statement", await run(), await state());
drop();
add("0001_probe", fs.readFileSync("/tmp/migtest/probe.sql", "utf8"));
log("L3 probe", await run(), await state());
drop();
const m18 = fs.readFileSync(P + "0018_application_packages.sql", "utf8");
console.log("0018 statements:", m18.split("--> statement-breakpoint").length);
add("0001_m18_fail_last", m18 + "\n--> statement-breakpoint\nSELECT 1/0;");
log("L4 0018 + failing last statement", await run(), await state());
drop();
{
  const h = postgres(url, { max: 1, ssl: false });
  const held = h.begin(async (tx) => {
    await tx.unsafe("LOCK TABLE public.cv_document_blocks IN ACCESS EXCLUSIVE MODE");
    await new Promise((r) => setTimeout(r, 9000));
  });
  await new Promise((r) => setTimeout(r, 500));
  add("0001_m18_locked", m18);
  log("L5 0018 while other session holds lock", await run(), await state());
  drop();
  await held;
  await h.end();
}
for (const f of fs.readdirSync(P).sort()) {
  add(f.replace(".sql", ""), fs.readFileSync(P + f, "utf8"));
  log("L6 " + f, await run(), await state());
}
await q.end();
