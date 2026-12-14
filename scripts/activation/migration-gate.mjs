import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const gitBlob = bytes => createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const sorted = xs => [...xs].sort();
const unique = xs => new Set(xs).size === xs.length;

export function verify({ baseline, journal, repoDrizzle, repoLegacy, live, pending = [] }) {
  const errors = [];
  const check = (ok, code) => { if (!ok) errors.push(code); };
  if (!Array.isArray(journal) || !Array.isArray(live?.drizzle) || !Array.isArray(live?.supabase_versions) || !Array.isArray(baseline?.drizzle) || !Array.isArray(baseline?.supabase_versions) || !Array.isArray(baseline?.legacy_files)) throw new Error('Invalid input shape');
  check(journal.every((x,i) => x.idx === i && Number.isSafeInteger(x.when) && /^[0-9]{4}_[a-zA-Z0-9_]+$/.test(x.tag) && (i===0 || x.when>journal[i-1].when)), 'invalid_journal_order');
  check(unique(journal.map(x=>x.tag)), 'duplicate_journal_tag');
  const local = journal.map(x => ({tag:x.tag,when:x.when,hash:repoDrizzle[x.tag]}));
  check(local.every(x => /^[a-f0-9]{64}$/.test(x.hash ?? '')), 'missing_or_invalid_sql_hash');
  check(same(sorted(Object.keys(repoDrizzle)), sorted(journal.map(x=>x.tag))), 'unjournaled_or_missing_sql');
  check(same(local.slice(0,baseline.drizzle.length),baseline.drizzle), 'immutable_drizzle_baseline_changed');
  const actual = live.drizzle.map(x=>({when:Number(x.created_at),hash:x.hash}));
  check(unique(actual.map(x=>x.when)), 'duplicate_live_drizzle_timestamp');
  check(actual.every((x,i)=>Number.isSafeInteger(x.when)&&/^[a-f0-9]{64}$/.test(x.hash)&&(i===0||x.when>actual[i-1].when)), 'invalid_live_drizzle_order');
  check(actual.length>=baseline.drizzle.length, 'live_baseline_missing');
  check(same(actual,local.slice(0,actual.length).map(({when,hash})=>({when,hash}))), 'live_drizzle_not_exact_prefix');
  check(unique(pending), 'duplicate_pending_tag');
  check(same(local.slice(actual.length).map(x=>x.tag), pending), 'unapproved_pending_migrations');
  check(same(sorted(live.supabase_versions.map(String)),sorted(baseline.supabase_versions.map(String))), 'historical_live_ledger_changed');
  check(same([...repoLegacy].sort((a,b)=>a.path.localeCompare(b.path)),[...baseline.legacy_files].sort((a,b)=>a.path.localeCompare(b.path))), 'historical_repo_files_changed');
  return {ok:errors.length===0,errors,drizzle:{repo:local.length,live:actual.length,pending:local.slice(actual.length).map(x=>x.tag)},legacy:{repo:repoLegacy.length,live:live.supabase_versions.length}};
}

function run() {
  const args=process.argv.slice(2);
  if(args.length<2) throw new Error('Usage: node scripts/activation/migration-gate.mjs ROOT LIVE_JSON [approved-pending-tag ...]');
  const [root,livePath,...pending]=args;
  const result=checkRepo(root,JSON.parse(readFileSync(livePath,'utf8')),pending);
  console.log(JSON.stringify(result,null,2));
  process.exitCode=result.ok?0:1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try { run(); } catch(error) { console.error(error.message); process.exitCode=2; }
}

export function checkRepo(root,live,pending) {
  const readJson=p=>JSON.parse(readFileSync(p,'utf8'));
  const base=readJson(join(root,'scripts/activation/migration-baseline.json'));
  const dir=join(root,'drizzle/migrations');
  const journal=readJson(join(dir,'meta/_journal.json')).entries;
  const repoDrizzle=Object.fromEntries(readdirSync(dir).filter(f=>f.endsWith('.sql')).map(f=>[f.slice(0,-4),sha256(readFileSync(join(dir,f)))]));
  const repoLegacy=readdirSync(join(root,'supabase/migrations')).filter(f=>f.endsWith('.sql')).map(f=>({path:'supabase/migrations/'+f,blob:gitBlob(readFileSync(join(root,'supabase/migrations',f)))}));
  return verify({baseline:base,journal,repoDrizzle,repoLegacy,live,pending});
}
