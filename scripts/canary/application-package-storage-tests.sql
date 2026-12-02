-- Local synthetic fixture only. All rows are rolled back; no production execution.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('11111111-1111-4111-8111-111111111111','package-a@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','package-b@example.invalid');
INSERT INTO public.applications(id,user_id,company_name) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Synthetic A'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','Synthetic B');

SET LOCAL ROLE service_role;
SELECT (public.application_package_create('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')->>'id') AS package_a \gset
SELECT public.application_package_create('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') IS NOT NULL;
SELECT (public.application_package_create('22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')->>'id') AS package_b \gset

DO $$ BEGIN
  IF (SELECT count(*) FROM public.application_packages)<>2 THEN RAISE EXCEPTION 'duplicate_package'; END IF;
  BEGIN
    PERFORM public.application_package_create('11111111-1111-4111-8111-111111111111','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
    RAISE EXCEPTION 'cross_owner_create_succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM<>'package_application_not_found' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS: idempotent creation and application ownership';
END $$;

SELECT public.application_package_apply_command(:'package_a','11111111-1111-4111-8111-111111111111',0,'save-1','payload-1',
 '{"phase":1,"status":"requires_input","next_action":"answer_questions"}', '{"facts":[],"language":"no"}',repeat('a',64));
SELECT public.application_package_apply_command(:'package_a','11111111-1111-4111-8111-111111111111',0,'save-1','payload-1',
 '{"phase":1,"status":"requires_input","next_action":"answer_questions"}', '{"facts":[],"language":"no"}',repeat('a',64));
DO $$ DECLARE p public.application_packages%ROWTYPE; BEGIN
 SELECT * INTO p FROM public.application_packages WHERE user_id='11111111-1111-4111-8111-111111111111';
 IF p.version<>1 OR p.current_revision<>1 THEN RAISE EXCEPTION 'duplicate_revision'; END IF;
 BEGIN
   PERFORM public.application_package_apply_command(p.id,p.user_id,0,'save-1','other-payload','{}',NULL,NULL);
   RAISE EXCEPTION 'idempotency_mismatch_succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'package_idempotency_conflict' THEN RAISE; END IF; END;
 BEGIN
   PERFORM public.application_package_apply_command(p.id,p.user_id,0,'stale','payload','{}',NULL,NULL);
   RAISE EXCEPTION 'stale_version_succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'package_version_conflict' THEN RAISE; END IF; END;
 BEGIN
   UPDATE public.application_package_revisions SET snapshot='{}' WHERE package_id=p.id;
   RAISE EXCEPTION 'revision_mutated';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'package_revision_immutable' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: retry, conflicting payload, optimistic version and immutable basis';
END $$;

INSERT INTO public.application_package_runs(package_id,user_id,revision,step,operation_key,input_payload)
 VALUES(:'package_a','11111111-1111-4111-8111-111111111111',1,'cv','old-cv','{}');
SELECT public.application_package_apply_command(:'package_a','11111111-1111-4111-8111-111111111111',1,'save-2','payload-2','{}','{"facts":[],"language":"en"}',repeat('b',64));
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.application_package_runs WHERE status<>'superseded') THEN RAISE EXCEPTION 'stale_run_active'; END IF;
 RAISE NOTICE 'PASS: new basis supersedes queued work';
END $$;

RESET ROLE;
INSERT INTO public.documents(id,user_id,document_type,title) VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','22222222-2222-4222-8222-222222222222','cv','Synthetic B CV');
SET LOCAL ROLE service_role;
DO $$ DECLARE p public.application_packages%ROWTYPE; BEGIN
 SELECT * INTO p FROM public.application_packages WHERE user_id='11111111-1111-4111-8111-111111111111';
 BEGIN
   INSERT INTO public.application_package_artifacts(package_id,user_id,revision,kind,document_id,content_hash)
     VALUES(p.id,p.user_id,p.current_revision,'cv','dddddddd-dddd-4ddd-8ddd-dddddddddddd',repeat('c',64));
   RAISE EXCEPTION 'cross_owner_document_succeeded';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'package_document_owner_mismatch' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: linked document must have same owner';
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.application_packages)<>1 THEN RAISE EXCEPTION 'owner_isolation_failed'; END IF;
 IF (SELECT count(*) FROM public.application_package_revisions)<>2 THEN RAISE EXCEPTION 'revision_read_failed'; END IF;
 IF has_table_privilege(current_user,'public.application_packages','INSERT') THEN RAISE EXCEPTION 'direct_write_allowed'; END IF;
 IF has_table_privilege(current_user,'public.application_package_runs','SELECT') THEN RAISE EXCEPTION 'internal_job_exposed'; END IF;
 IF has_function_privilege(current_user,'public.application_package_create(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'service_rpc_exposed'; END IF;
 RAISE NOTICE 'PASS: authenticated owner reads only own package; writes and internal runs denied';
END $$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.application_packages)<>1 OR (SELECT count(*) FROM public.application_package_revisions)<>0 THEN RAISE EXCEPTION 'second_user_isolation_failed'; END IF;
 RAISE NOTICE 'PASS: second user cannot read first users basis';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('anon','public.application_packages','SELECT') THEN RAISE EXCEPTION 'anonymous_read_allowed'; END IF;
 IF has_function_privilege('anon','public.application_package_create(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'anonymous_rpc_allowed'; END IF;
 RAISE NOTICE 'PASS: anonymous access denied';
END $$;
ROLLBACK;
