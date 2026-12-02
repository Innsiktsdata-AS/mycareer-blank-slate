-- Synthetic only; every write is rolled back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('11111111-1111-4111-8111-111111111111','docs@example.invalid');
INSERT INTO public.applications(id,user_id,company_name) VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Synthetic documents');
SET LOCAL ROLE service_role;
DO $$ DECLARE p public.application_packages%ROWTYPE; cv jsonb; letter jsonb; edited jsonb; failed boolean:=false;
BEGIN
 SELECT * INTO p FROM jsonb_populate_record(NULL::public.application_packages,public.application_package_create('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
 PERFORM public.application_package_apply_command(p.id,p.user_id,0,'basis','basis','{"intake":{"language":"no"}}','{}',repeat('a',64),NULL);
 cv:=public.application_package_store_document(p.id,p.user_id,1,'cv',repeat('b',64),'[{"id":"b1","section":"experience","text":"Synthetic role","factIds":[],"requirementIds":[],"locked":false}]','{}');
 BEGIN PERFORM public.application_package_approve_document(p.id,p.user_id,(cv->>'documentId')::uuid,repeat('b',64),1); EXCEPTION WHEN OTHERS THEN IF SQLERRM='package_document_not_reviewed' THEN failed:=true; ELSE RAISE; END IF; END;
 IF NOT failed THEN RAISE EXCEPTION 'approval_bypassed_review'; END IF;
 UPDATE public.application_package_artifacts SET metadata=metadata||'{"claims":[],"issues":[],"assessed":true,"layoutVerified":true}' WHERE document_id=(cv->>'documentId')::uuid;
 PERFORM public.application_package_approve_document(p.id,p.user_id,(cv->>'documentId')::uuid,repeat('b',64),1);
 IF NOT EXISTS(SELECT 1 FROM public.cv_document_blocks WHERE document_id=(cv->>'documentId')::uuid AND source_snapshot_hash=repeat('b',64)) THEN RAISE EXCEPTION 'existing_block_store_not_used'; END IF;
 RAISE NOTICE 'PASS: exact document approval requires claim review, assessment and actual layout; existing block storage retained';
 SELECT * INTO p FROM public.application_packages WHERE id=p.id;
 letter:=public.application_package_store_document(p.id,p.user_id,p.version,'letter',repeat('c',64),'[{"id":"l1","section":"letter","text":"Synthetic motivation","factIds":[],"requirementIds":[],"locked":false}]','{}');
 SELECT * INTO p FROM public.application_packages WHERE id=p.id;
 edited:=public.application_package_store_document(p.id,p.user_id,p.version,'cv',repeat('d',64),'[{"id":"b1","section":"experience","text":"Edited role","factIds":[],"requirementIds":[],"locked":true}]','{}');
 IF EXISTS(SELECT 1 FROM public.application_package_artifacts WHERE document_id=(edited->>'documentId')::uuid AND approved_at IS NOT NULL) THEN RAISE EXCEPTION 'approval_inherited'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.application_package_artifacts WHERE document_id=(cv->>'documentId')::uuid AND approved_hash=repeat('b',64)) THEN RAISE EXCEPTION 'historical_approval_lost'; END IF;
 IF EXISTS(SELECT 1 FROM public.application_packages WHERE id=p.id AND workflow->>'letterDocumentId' IS NOT NULL) THEN RAISE EXCEPTION 'letter_kept_after_cv_changed'; END IF;
 IF (SELECT count(*) FROM public.application_package_artifacts WHERE package_id=p.id)<>3 THEN RAISE EXCEPTION 'version_history_replaced'; END IF;
 RAISE NOTICE 'PASS: edited CV invalidates active letter, retains old approved history and cannot inherit approval';
END; $$;
ROLLBACK;
