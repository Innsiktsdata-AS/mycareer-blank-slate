"""Local-only behavioural tests against the exported production RPC definitions.
Uses an ephemeral database in the existing isolated Supabase container. No model calls.
The export omits FK/check constraints and triggers; this tests RPC ownership and RLS,
not all production schema invariants. Admin role checks return false for test users.
"""
import pathlib, subprocess, uuid
ROOT = pathlib.Path(__file__).resolve().parents[2]
CONTAINER = 'supabase_db_miwzhbludgwvskmsfqnq'
DB = 'km_security_' + uuid.uuid4().hex[:10]
def run(args, data=None):
    return subprocess.run(args, input=data, text=True, capture_output=True, check=True).stdout

def sql(text, database=DB):
    p = subprocess.run(['docker','exec','-i',CONTAINER,'psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d',database],input=text,text=True,capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout + p.stderr

ports=run(['docker','port',CONTAINER,'5432/tcp'])
if ':55322' not in ports: raise RuntimeError('isolated_local_port_required')
# Use unaligned output to retain the exact definitions without psql table formatting.
auth=run(['docker','exec',CONTAINER,'psql','-X','-At','-U','postgres','-d','postgres','-c',"select pg_get_functiondef(oid)||';' from pg_proc where oid in ('auth.uid()'::regprocedure,'auth.role()'::regprocedure);"])
run(['docker','exec',CONTAINER,'createdb','-U','postgres',DB])
try:
    sql("CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;"+auth+"CREATE TYPE public.app_role AS ENUM ('admin','user'); CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS 'select false';")
    sql((ROOT/'docs/operations/security-rpc-test-schema-2026-12-02.sql').read_text())
    tests=r'''
CREATE FUNCTION public.check_test(ok boolean, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION public.expect_denied(stmt text, expected_state text, label text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN IF SQLSTATE=expected_state THEN RAISE NOTICE 'PASS: %',label; RETURN; ELSE RAISE; END IF; END; RAISE EXCEPTION 'FAIL allowed: %',label; END $$;
INSERT INTO public.cv_generation_jobs(id,user_id,document_group_id,job_kind) VALUES ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001',gen_random_uuid(),'cv'),('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002',gen_random_uuid(),'cv');
INSERT INTO public.cv_imports(id,user_id,import_type) VALUES ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','test'),('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','test');
INSERT INTO public.lead_dedupe_keys(user_id,dedupe_key,source,source_priority) VALUES ('00000000-0000-4000-8000-000000000002','b-lead','original',1);
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SELECT check_test(auth.uid()='00000000-0000-4000-8000-000000000001'::uuid AND auth.role()='authenticated','real authenticated claims active');
SELECT check_test(register_lead(auth.uid(),'test',1::smallint,'a-lead','test',null),'A can register own lead');
SELECT expect_denied($q$select register_lead('00000000-0000-4000-8000-000000000002','attacker',9::smallint,'b-lead','test',null)$q$,'42501','A cannot reroute B lead');
SELECT check_test((internal_ai_get_cv_generation(auth.uid(),'10000000-0000-4000-8000-000000000001')->>'ok')::boolean,'A reads own generation');
SELECT check_test(internal_ai_get_cv_generation('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002')->>'error_code'='not_found','A cannot read B generation by forged user id');
SELECT check_test(internal_ai_get_cv_generation(auth.uid(),'10000000-0000-4000-8000-000000000002')->>'error_code'='not_found','A cannot read B generation by forged job id');
SELECT check_test(cv_review_basis_reconcile('20000000-0000-4000-8000-000000000001')->>'updates'='0','A reconciles own import');
SELECT expect_denied($q$select cv_review_basis_reconcile('20000000-0000-4000-8000-000000000002')$q$,'P0001','A cannot reconcile B import');
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SELECT check_test((internal_ai_get_cv_generation(auth.uid(),'10000000-0000-4000-8000-000000000002')->>'ok')::boolean,'B reads own generation');
SELECT check_test(internal_ai_get_cv_generation('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001')->>'error_code'='not_found','B cannot read A generation');
SELECT expect_denied($q$select register_lead('00000000-0000-4000-8000-000000000001','attacker',9::smallint,'a-lead','test',null)$q$,'42501','B cannot reroute A lead');
SELECT expect_denied($q$select cv_review_basis_reconcile('20000000-0000-4000-8000-000000000001')$q$,'P0001','B cannot reconcile A import');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SELECT expect_denied($q$select cv_review_basis_reconcile('20000000-0000-4000-8000-000000000001')$q$,'42501','anonymous cannot execute reconcile');
SELECT expect_denied($q$select internal_ai_get_cv_generation('00000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001')$q$,'42501','anonymous cannot execute generation read');
SELECT expect_denied($q$select register_lead('00000000-0000-4000-8000-000000000001','attacker',9::smallint,'a-lead','test',null)$q$,'42501','anonymous cannot execute lead write');
INSERT INTO result_access_signups(email) VALUES ('synthetic@example.invalid');
SELECT check_test(true,'anonymous may submit ungranted signup');
SELECT expect_denied($q$insert into result_access_signups(email,access_token) values ('synthetic@example.invalid','forged')$q$,'42501','anonymous cannot mint token');
SELECT expect_denied($q$insert into result_access_signups(email,access_granted_at) values ('synthetic@example.invalid',now())$q$,'42501','anonymous cannot grant access time');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SELECT expect_denied($q$insert into result_access_signups(email,access_token) values ('synthetic@example.invalid','forged')$q$,'42501','authenticated cannot mint token');
RESET ROLE;
SELECT check_test((SELECT source='original' AND source_priority=1 FROM lead_dedupe_keys WHERE dedupe_key='b-lead'),'B lead unchanged after attacks');
SELECT check_test((SELECT source='test' AND source_priority=1 FROM lead_dedupe_keys WHERE dedupe_key='a-lead'),'A lead unchanged after attacks');
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT check_test(register_lead('00000000-0000-4000-8000-000000000002','service',2::smallint,'b-lead','test',null),'service lead write preserved');
SELECT check_test((internal_ai_get_cv_generation('00000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002')->>'ok')::boolean,'service generation read preserved');
SELECT check_test(cv_review_basis_reconcile('20000000-0000-4000-8000-000000000002')->>'updates'='0','service reconciliation preserved');
ROLLBACK;
'''
    out=sql(tests)
    for line in out.splitlines():
        if 'PASS:' in line: print(line)
    print('All ownership/RLS checks passed; isolated test database will be removed.')
finally:
    run(['docker','exec',CONTAINER,'dropdb','-U','postgres',DB])
