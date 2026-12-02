-- Named local synthetic fixture. Nothing is committed.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('11111111-1111-4111-8111-111111111111','queue-a@example.invalid');
INSERT INTO public.applications(id,user_id,company_name) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Synthetic queue');
SET LOCAL ROLE service_role;
SELECT (public.application_package_create('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')->>'id') AS package_a \gset
SELECT public.application_package_apply_command(:'package_a','11111111-1111-4111-8111-111111111111',0,'start','start-hash',
 '{"status":"running","workflow":{"marker":"original"}}','{"facts":[]}',repeat('a',64),'{"step":"cv","input":{"language":"no"}}');
DO $$ DECLARE p public.application_packages%ROWTYPE; r jsonb; other jsonb; run_id uuid; fence_a bigint; fence_b bigint; result jsonb; BEGIN
 SELECT * INTO p FROM public.application_packages LIMIT 1;
 IF (SELECT count(*) FROM public.application_package_runs WHERE package_id=p.id)<>1 THEN RAISE EXCEPTION 'enqueue_not_atomic'; END IF;
 r:=public.application_package_claim('aaaaaaaa-1111-4111-8111-111111111111',p.id,p.user_id);
 run_id:=(r->>'id')::uuid; fence_a:=(r->>'fence')::bigint;
 IF run_id IS NULL THEN RAISE EXCEPTION 'claim_missing'; END IF;
 other:=public.application_package_claim('bbbbbbbb-2222-4222-8222-222222222222',p.id,p.user_id);
 IF other IS NOT NULL THEN RAISE EXCEPTION 'double_claim'; END IF;
 result:=public.application_package_reserve(run_id,'bbbbbbbb-2222-4222-8222-222222222222',fence_a,0.3,'{"model":"synthetic"}');
 IF result->>'status' IS DISTINCT FROM 'stale_lease' THEN RAISE EXCEPTION 'wrong_worker_reserved'; END IF;
 result:=public.application_package_reserve(run_id,'aaaaaaaa-1111-4111-8111-111111111111',fence_a,0.3,'{"model":"synthetic"}');
 IF result->>'status' IS DISTINCT FROM 'reserved' THEN RAISE EXCEPTION 'reservation_missing'; END IF;
 result:=public.application_package_reserve(run_id,'aaaaaaaa-1111-4111-8111-111111111111',fence_a,0.3,'{"model":"synthetic"}');
 IF result->>'status' IS DISTINCT FROM 'already_reserved' THEN RAISE EXCEPTION 'duplicate_reservation'; END IF;
 IF (SELECT model_calls FROM public.application_packages WHERE id=p.id)<>1 THEN RAISE EXCEPTION 'duplicate_call_count'; END IF;
 RAISE NOTICE 'PASS: atomic queue creation, exclusive claim and exactly one reservation';

 UPDATE public.application_package_runs SET lease_until=now()-interval '1 second' WHERE id=run_id;
 r:=public.application_package_claim('bbbbbbbb-2222-4222-8222-222222222222',p.id,p.user_id);
 fence_b:=(r->>'fence')::bigint;
 IF fence_b<=fence_a OR (r->>'attempt')::integer<>2 THEN RAISE EXCEPTION 'fence_not_advanced'; END IF;
 IF (SELECT spent_usd FROM public.application_packages WHERE id=p.id)<>0.3 OR (SELECT reserved_usd FROM public.application_packages WHERE id=p.id)<>0 THEN RAISE EXCEPTION 'unknown_attempt_assumed_free'; END IF;
 result:=public.application_package_finish_run(run_id,'aaaaaaaa-1111-4111-8111-111111111111',fence_a,'{}','{"marker":"stale"}',2,'ready_for_review','review_cv',NULL,NULL,0.01);
 IF result->>'status' IS DISTINCT FROM 'stale_lease' THEN RAISE EXCEPTION 'stale_worker_committed'; END IF;
 IF (SELECT workflow->>'marker' FROM public.application_packages WHERE id=p.id) IS DISTINCT FROM 'original' THEN RAISE EXCEPTION 'stale_workflow'; END IF;
 RAISE NOTICE 'PASS: expired paid work is charged conservatively and old worker is fenced';

 result:=public.application_package_reserve(run_id,'bbbbbbbb-2222-4222-8222-222222222222',fence_b,0.2,'{"model":"synthetic"}');
 IF result->>'status' IS DISTINCT FROM 'reserved' THEN RAISE EXCEPTION 'retry_not_reserved'; END IF;
 result:=public.application_package_finish_run(run_id,'bbbbbbbb-2222-4222-8222-222222222222',fence_b,'{"version":"ok"}','{"marker":"complete"}',2,'ready_for_review','review_cv',NULL,NULL,0.1);
 IF result->>'status' IS DISTINCT FROM 'completed' THEN RAISE EXCEPTION 'completion_failed'; END IF;
 PERFORM public.application_package_finish_run(run_id,'bbbbbbbb-2222-4222-8222-222222222222',fence_b,'{"version":"ok"}','{}',2,'ready_for_review','review_cv',NULL,NULL,0.1);
 IF (SELECT spent_usd FROM public.application_packages WHERE id=p.id)<>0.4 OR (SELECT reserved_usd FROM public.application_packages WHERE id=p.id)<>0 THEN RAISE EXCEPTION 'cost_not_idempotent'; END IF;
 RAISE NOTICE 'PASS: actual settlement and duplicate completion never debit twice';

 run_id:=public.application_package_enqueue(p.id,p.user_id,1,'cv','budget-test','{}');
 r:=public.application_package_claim('aaaaaaaa-1111-4111-8111-111111111111',p.id,p.user_id);
 UPDATE public.application_packages SET spent_usd=1.95 WHERE id=p.id;
 result:=public.application_package_reserve(run_id,'aaaaaaaa-1111-4111-8111-111111111111',(r->>'fence')::bigint,0.1,'{}');
 IF result->>'status' IS DISTINCT FROM 'budget_exceeded' THEN RAISE EXCEPTION 'spend_cap_bypassed'; END IF;
 UPDATE public.application_packages SET spent_usd=0.4,model_calls=32 WHERE id=p.id;
 result:=public.application_package_reserve(run_id,'aaaaaaaa-1111-4111-8111-111111111111',(r->>'fence')::bigint,0.1,'{}');
 IF result->>'status' IS DISTINCT FROM 'budget_exceeded' THEN RAISE EXCEPTION 'call_cap_bypassed'; END IF;
 UPDATE public.application_packages SET model_calls=2 WHERE id=p.id;
 RAISE NOTICE 'PASS: both package spend and total model-call caps are enforced before paid work';

 SELECT * INTO p FROM public.application_packages WHERE id=p.id;
 PERFORM public.application_package_apply_command(p.id,p.user_id,p.version,'new-basis','new-hash','{}','{"facts":[],"changed":true}',repeat('b',64));
 result:=public.application_package_finish_run(run_id,'aaaaaaaa-1111-4111-8111-111111111111',(r->>'fence')::bigint,'{}','{"marker":"obsolete"}',2,'ready_for_review','review_cv',NULL,NULL,0);
 IF result->>'status' IS DISTINCT FROM 'superseded' THEN RAISE EXCEPTION 'old_revision_committed'; END IF;
 IF (SELECT workflow->>'marker' FROM public.application_packages WHERE id=p.id) IS DISTINCT FROM 'complete' THEN RAISE EXCEPTION 'obsolete_workflow'; END IF;
 RAISE NOTICE 'PASS: late completion of an old revision cannot overwrite current workflow';
END $$;
ROLLBACK;
