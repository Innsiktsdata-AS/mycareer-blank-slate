BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('11111111-1111-4111-8111-111111111111','facts-a@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','facts-b@example.invalid');
INSERT INTO public.applications(id,user_id,company_name) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Synthetic facts');
SET LOCAL ROLE service_role;
SELECT (public.application_package_create('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')->>'id') AS package_a \gset
SELECT public.application_package_apply_command(:'package_a','11111111-1111-4111-8111-111111111111',0,'intake','hash','{"workflow":{"factChanges":[{"key":"new_role","status":"pending"},{"key":"new_result","status":"pending"},{"key":"new_metric","status":"pending"},{"key":"exclude_me","status":"pending"}]}}','{"facts":[]}',repeat('a',64));
DO $$ DECLARE p public.application_packages%ROWTYPE; changes jsonb; result jsonb; role_id uuid; achievement_id uuid; metric_id uuid; before_count integer; BEGIN
 SELECT * INTO p FROM public.application_packages LIMIT 1;
 changes:=jsonb_build_array(
  jsonb_build_object('key','new_role','confirm',true,'fact_hash',repeat('1',64),'fact',jsonb_build_object('key','new_role','answerKey','experience','atomType','role','content','Prosjektleder i Eksempelselskap','sourceQuote','Jeg var prosjektleder i Eksempelselskap.','parentId',NULL,'parentFactKey',NULL,'eventStart',NULL,'eventEnd',NULL,'eventPrecision',NULL,'structuredData','{}'::jsonb,'isEstimate',false)),
  jsonb_build_object('key','new_result','confirm',true,'fact_hash',repeat('2',64),'fact',jsonb_build_object('key','new_result','answerKey','result','atomType','achievement','content','Forbedret leveringstiden','sourceQuote','Jeg forbedret leveringstiden.','parentId',NULL,'parentFactKey','new_role','eventStart',NULL,'eventEnd',NULL,'eventPrecision',NULL,'structuredData','{}'::jsonb,'isEstimate',false)),
  jsonb_build_object('key','new_metric','confirm',true,'fact_hash',repeat('3',64),'fact',jsonb_build_object('key','new_metric','answerKey','result','atomType','metric','content','Omtrent 20 prosent kortere leveringstid','sourceQuote','Anslagsvis 20 prosent kortere leveringstid.','parentId',NULL,'parentFactKey','new_result','eventStart',NULL,'eventEnd',NULL,'eventPrecision',NULL,'structuredData','{"value":20,"unit":"%"}'::jsonb,'isEstimate',true)),
  jsonb_build_object('key','exclude_me','confirm',false)
 );
 result:=public.application_package_confirm_facts(p.id,p.user_id,1,'confirm','confirm-hash',changes);
 SELECT atom_id INTO role_id FROM public.application_package_fact_receipts WHERE package_id=p.id AND fact_key='new_role';
 SELECT atom_id INTO achievement_id FROM public.application_package_fact_receipts WHERE package_id=p.id AND fact_key='new_result';
 SELECT atom_id INTO metric_id FROM public.application_package_fact_receipts WHERE package_id=p.id AND fact_key='new_metric';
 IF role_id IS NULL OR achievement_id IS NULL OR metric_id IS NULL THEN RAISE EXCEPTION 'canonical_facts_missing'; END IF;
 IF (SELECT parent_atom_id FROM public.career_atoms WHERE id=achievement_id) IS DISTINCT FROM role_id THEN RAISE EXCEPTION 'achievement_role_lost'; END IF;
 IF (SELECT parent_atom_id FROM public.career_atoms WHERE id=metric_id) IS DISTINCT FROM achievement_id THEN RAISE EXCEPTION 'metric_achievement_lost'; END IF;
 IF (SELECT structured_data->>'is_estimate' FROM public.career_atoms WHERE id=metric_id) IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'estimate_lost'; END IF;
 IF EXISTS(SELECT 1 FROM public.career_atoms WHERE user_id=p.user_id AND (attestation<>'selvrapportert' OR confidence<>'verified' OR NOT user_confirmed)) THEN RAISE EXCEPTION 'confirmation_provenance_lost'; END IF;
 IF EXISTS(SELECT 1 FROM public.application_package_fact_receipts WHERE fact_key='exclude_me') THEN RAISE EXCEPTION 'excluded_fact_saved'; END IF;
 RAISE NOTICE 'PASS: explicit confirmation writes canonical role/result/metric, preserves estimates and excludes rejected facts';
 SELECT count(*) INTO before_count FROM public.career_atoms;
 PERFORM public.application_package_confirm_facts(p.id,p.user_id,1,'confirm','confirm-hash',changes);
 IF (SELECT count(*) FROM public.career_atoms)<>before_count THEN RAISE EXCEPTION 'retry_duplicated_facts'; END IF;
 IF (SELECT version FROM public.application_packages WHERE id=p.id)<>2 THEN RAISE EXCEPTION 'retry_changed_version'; END IF;
 BEGIN
  PERFORM public.application_package_confirm_facts(p.id,p.user_id,1,'confirm','changed-hash',changes);
  RAISE EXCEPTION 'changed_confirmation_accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'package_idempotency_conflict' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: confirmation, atom receipts and workflow are idempotent in one transaction';

 INSERT INTO public.career_atoms(id,user_id,atom_kind,atom_type,content_no,confidence,user_confirmed,source_type)
  VALUES('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','evidens','role','Other user role','verified',true,'user_input');
 SELECT * INTO p FROM public.application_packages WHERE id=p.id;
 PERFORM public.application_package_apply_command(p.id,p.user_id,p.version,'bad-fact-basis','bad-fact-basis-hash',
  '{"workflow":{"factChanges":[{"key":"safe_first","status":"pending"},{"key":"wrong_owner","status":"pending"}]}}',NULL,NULL);
 SELECT * INTO p FROM public.application_packages WHERE id=p.id;
 SELECT count(*) INTO before_count FROM public.career_atoms;
 changes:=jsonb_build_array(
  jsonb_build_object('key','safe_first','confirm',true,'fact_hash',repeat('4',64),'fact',jsonb_build_object('key','safe_first','atomType','role','content','Must roll back','structuredData','{}'::jsonb)),
  jsonb_build_object('key','wrong_owner','confirm',true,'fact_hash',repeat('5',64),'fact',jsonb_build_object('key','wrong_owner','atomType','achievement','content','Wrong owner','parentId','cccccccc-cccc-4ccc-8ccc-cccccccccccc','structuredData','{}'::jsonb))
 );
 BEGIN
  PERFORM public.application_package_confirm_facts(p.id,p.user_id,p.version,'bad-confirm','bad-confirm-hash',changes);
  RAISE EXCEPTION 'foreign_parent_accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'fact_parent_not_owned' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM public.career_atoms)<>before_count OR EXISTS(SELECT 1 FROM public.application_package_fact_receipts WHERE fact_key='safe_first') THEN RAISE EXCEPTION 'partial_confirmation_committed'; END IF;
 RAISE NOTICE 'PASS: foreign parent is rejected and preceding writes roll back atomically';
END $$;
ROLLBACK;
