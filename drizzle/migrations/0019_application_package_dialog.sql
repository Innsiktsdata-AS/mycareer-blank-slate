-- Lock guard (Lovable, 2026-12-01): wait at most 5 s for a lock and 60 s per statement.
-- SET LOCAL only has effect inside a transaction. The check below stops the migration
-- before any change is made if the limits are not in effect in this transaction.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $guard$ BEGIN
  IF current_setting('lock_timeout') <> '5s' OR current_setting('statement_timeout') <> '1min' THEN
    RAISE EXCEPTION 'application_package_migration_requires_transaction_timeouts';
  END IF;
END $guard$;
-- End of lock guard. Everything below is byte-identical to Codex PR #32.
-- Direct explicit user confirmation is sufficient for skills; automatic material extraction still needs result evidence.
ALTER TABLE public.career_atoms DROP CONSTRAINT career_atoms_kompetanse_verified_ck;
ALTER TABLE public.career_atoms ADD CONSTRAINT career_atoms_kompetanse_verified_ck CHECK (
  NOT (atom_type='skill' AND confidence='verified')
  OR COALESCE(array_length(evidence_atom_ids,1),0)>=1
  OR (user_confirmed IS TRUE AND source_type='user_input' AND attestation='selvrapportert')
);
--> statement-breakpoint
-- User-confirmed facts are sufficient; documents remain independent provenance.
CREATE OR REPLACE FUNCTION public.application_package_confirm_facts(
 p_package_id uuid,p_user_id uuid,p_expected_version integer,p_operation_key text,p_payload_hash text,p_changes jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE p public.application_packages%ROWTYPE; cmd public.application_package_commands%ROWTYPE;
 c jsonb; f jsonb; original jsonb; changed jsonb; v_workflow jsonb; v_atom uuid; v_parent uuid; parent_type text;
 prior_atom public.career_atoms%ROWTYPE;
 receipt public.application_package_fact_receipts%ROWTYPE; v_hash text; v_key text; v_ids jsonb:='[]'::jsonb;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'package_not_found'; END IF;
 SELECT * INTO cmd FROM public.application_package_commands WHERE package_id=p.id AND operation_key=p_operation_key;
 IF cmd.package_id IS NOT NULL THEN
  IF cmd.payload_hash<>p_payload_hash THEN RAISE EXCEPTION 'package_idempotency_conflict'; END IF;
  RETURN cmd.result;
 END IF;
 IF p.version<>p_expected_version THEN RAISE EXCEPTION 'package_version_conflict'; END IF;
 IF p_changes IS NULL OR jsonb_typeof(p_changes)<>'array' OR jsonb_array_length(p_changes)>15 THEN RAISE EXCEPTION 'invalid_fact_changes'; END IF;
 v_workflow:=p.workflow;
 FOR c IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
  v_key:=c->>'key';
  SELECT value INTO original FROM jsonb_array_elements(COALESCE(v_workflow->'factChanges','[]'::jsonb)) WHERE value->>'key'=v_key;
  IF original IS NULL OR original->>'status' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'fact_change_not_pending'; END IF;
  changed:=original;
  IF c->'confirm'='true'::jsonb THEN
   f:=c->'fact'; v_hash:=c->>'fact_hash';
   IF jsonb_typeof(f)<>'object' OR f->>'key' IS DISTINCT FROM v_key OR v_hash IS NULL OR v_hash!~'^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'invalid_fact_change'; END IF;
   IF f->>'atomType' NOT IN ('role','achievement','metric','education','certification','course','project','volunteer','language','skill') THEN RAISE EXCEPTION 'invalid_fact_type'; END IF;
   IF length(btrim(COALESCE(f->>'content','')))=0 OR length(f->>'content')>2000 THEN RAISE EXCEPTION 'invalid_fact_content'; END IF;
   v_parent:=NULLIF(f->>'parentId','')::uuid;
   IF NULLIF(f->>'parentFactKey','') IS NOT NULL THEN
    SELECT atom_id INTO v_parent FROM public.application_package_fact_receipts WHERE package_id=p.id AND user_id=p.user_id AND fact_key=f->>'parentFactKey';
    IF v_parent IS NULL THEN RAISE EXCEPTION 'fact_parent_not_resolved'; END IF;
   END IF;
   parent_type:=NULL;
   IF v_parent IS NOT NULL THEN
    SELECT atom_type INTO parent_type FROM public.career_atoms WHERE id=v_parent AND user_id=p.user_id AND is_active;
    IF parent_type IS NULL THEN RAISE EXCEPTION 'fact_parent_not_owned'; END IF;
   END IF;
   IF (f->>'atomType'='role' AND v_parent IS NOT NULL)
    OR (f->>'atomType'='achievement' AND parent_type IS DISTINCT FROM 'role' AND NOT (v_parent IS NULL AND f->'structuredData'->>'origin_dialog'='true'))
    OR (f->>'atomType'='metric' AND parent_type IS DISTINCT FROM 'achievement' AND NOT (v_parent IS NULL AND f->'structuredData'->>'origin_dialog'='true')) THEN RAISE EXCEPTION 'invalid_fact_hierarchy'; END IF;
   SELECT * INTO receipt FROM public.application_package_fact_receipts WHERE package_id=p.id AND fact_key=v_key;
   IF receipt.package_id IS NOT NULL THEN
    IF receipt.fact_hash<>v_hash THEN RAISE EXCEPTION 'fact_confirmation_conflict'; END IF;
    IF receipt.atom_id IS NULL THEN RAISE EXCEPTION 'confirmed_fact_no_longer_available'; END IF;
    v_atom:=receipt.atom_id;
   ELSE
    IF NULLIF(f->>'replacesFactId','') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.career_atoms WHERE id=(f->>'replacesFactId')::uuid AND user_id=p.user_id
      AND is_active AND user_confirmed AND atom_type=f->>'atomType'
    ) THEN RAISE EXCEPTION 'fact_correction_target_conflict'; END IF;
    prior_atom:=NULL;
    IF NULLIF(f->>'replacesFactId','') IS NOT NULL THEN
      SELECT * INTO prior_atom FROM public.career_atoms WHERE id=(f->>'replacesFactId')::uuid AND user_id=p.user_id FOR UPDATE;
      -- A wording correction must not erase an earlier confirmed date, validity or attribution.
      IF f->>'eventStart' IS NULL AND prior_atom.event_start IS NOT NULL THEN
        f:=f||jsonb_build_object('eventStart',prior_atom.event_start,'eventEnd',prior_atom.event_end,'eventPrecision',prior_atom.event_precision);
      END IF;
      IF v_parent IS NULL THEN v_parent:=prior_atom.parent_atom_id; END IF;
      f:=f||jsonb_build_object('structuredData',COALESCE(prior_atom.structured_data,'{}')||COALESCE(f->'structuredData','{}'));
    END IF;
    INSERT INTO public.career_atoms(user_id,atom_kind,atom_type,content_no,parent_atom_id,structured_data,
      source_type,source_ref,source_quote,confidence,attestation,user_confirmed,is_active,event_start,event_end,event_precision,valid_from,valid_to,evidence_atom_ids)
    VALUES(p.user_id,'evidens',f->>'atomType',f->>'content',v_parent,
      COALESCE(f->'structuredData','{}'::jsonb)||jsonb_build_object('is_estimate',COALESCE((f->>'isEstimate')::boolean,false),'origin','application_package','package_id',p.id,'answer_key',f->>'answerKey','replaces_atom_id',f->>'replacesFactId'),
      'user_input','application_package:'||p.id::text||':'||v_key,
      COALESCE(f->>'sourceQuote','')||E'\nBekreftet av bruker: '||(f->>'content'),
      'verified','selvrapportert',true,true,NULLIF(f->>'eventStart','')::date,NULLIF(f->>'eventEnd','')::date,NULLIF(f->>'eventPrecision',''),prior_atom.valid_from,prior_atom.valid_to,COALESCE(prior_atom.evidence_atom_ids,'{}'::uuid[]))
    RETURNING id INTO v_atom;
    IF NULLIF(f->>'replacesFactId','') IS NOT NULL THEN
      -- Preserve the original and all of its document links as historical evidence.
      -- The replacement is explicitly user-confirmed and gains no inherited documentary status.
      UPDATE public.career_atoms SET is_active=false WHERE id=(f->>'replacesFactId')::uuid AND user_id=p.user_id;
      UPDATE public.career_atoms SET parent_atom_id=v_atom WHERE parent_atom_id=(f->>'replacesFactId')::uuid AND user_id=p.user_id AND is_active;
      UPDATE public.career_atoms SET evidence_atom_ids=array_replace(evidence_atom_ids,(f->>'replacesFactId')::uuid,v_atom)
        WHERE user_id=p.user_id AND is_active AND (f->>'replacesFactId')::uuid=ANY(evidence_atom_ids);
    END IF;
    -- Canonical parent hierarchy, also used by explicit v4 writes.
    -- The legacy career_atom_links review table requires a CV-import id;
    -- package sparring must never fabricate an import just to satisfy that context.
    INSERT INTO public.application_package_fact_receipts(package_id,user_id,fact_key,fact_hash,atom_id) VALUES(p.id,p.user_id,v_key,v_hash,v_atom);
   END IF;
   changed:=f||jsonb_build_object('status','confirmed','atomId',v_atom);
   v_ids:=v_ids||jsonb_build_array(v_atom);
  ELSE
   changed:=original||jsonb_build_object('status','excluded');
  END IF;
  SELECT jsonb_agg(CASE WHEN value->>'key'=v_key THEN changed ELSE value END) INTO original
   FROM jsonb_array_elements(v_workflow->'factChanges');
  v_workflow:=jsonb_set(v_workflow,'{factChanges}',original,true);
 END LOOP;
 SELECT COALESCE(jsonb_agg(DISTINCT value),'[]'::jsonb) INTO v_ids
  FROM jsonb_array_elements(COALESCE(v_workflow->'confirmedFactIds','[]'::jsonb)||v_ids);
 v_workflow:=v_workflow||jsonb_build_object('confirmedFactIds',v_ids,'selectionDirty',true);
 RETURN public.application_package_apply_command(p.id,p.user_id,p_expected_version,p_operation_key,p_payload_hash,
  jsonb_build_object('workflow',v_workflow,'status','requires_input','phase',1,'next_action',
   CASE WHEN v_workflow?'dialog' THEN 'answer_questions' WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(v_workflow->'factChanges') q WHERE q->>'status'='pending') THEN 'confirm_facts' ELSE 'generate_cv' END),NULL,NULL,NULL);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_confirm_facts(uuid,uuid,integer,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_confirm_facts(uuid,uuid,integer,text,text,jsonb) TO service_role;
--> statement-breakpoint
INSERT INTO ai.model_profiles(profile_key,task_key,model_id,prompt_version,max_tokens,request_options,capabilities,cost_tier,is_active)
VALUES('application_package_answer_refinement_v1','application_package_answer_refinement','claude-haiku-5-5','1.0.0',8000,
'{"thinking":{"type":"disabled"},"output_config":{"effort":"low"}}',
'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}', 'cheap',true)
ON CONFLICT(profile_key) DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.application_package_finish_dialog(
 p_run_id uuid,p_worker_id uuid,p_fence bigint,p_result jsonb,p_workflow_patch jsonb,
 p_phase integer,p_status text,p_next_action text,p_next jsonb,p_error_code text,p_cost_usd numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE; r public.application_package_runs%ROWTYPE;
 item jsonb; proposal jsonb; settled jsonb; v_items jsonb; v_facts jsonb; key text;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=(SELECT package_id FROM public.application_package_runs WHERE id=p_run_id) FOR UPDATE;
 SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id FOR UPDATE;
 IF r.status='completed' AND r.worker_id=p_worker_id AND r.fence=p_fence THEN RETURN r.result; END IF;
 IF r.worker_id IS DISTINCT FROM p_worker_id OR r.fence IS DISTINCT FROM p_fence OR r.status NOT IN ('running','superseded') THEN RAISE EXCEPTION 'stale_lease'; END IF;
 key:=r.input_payload->>'dialogKey';
 SELECT value INTO item FROM jsonb_array_elements(COALESCE(p.workflow->'dialog'->'items','[]')) WHERE value->>'key'=key;
 IF r.revision<>p.current_revision OR item IS NULL OR item->>'sourceVersion' IS DISTINCT FROM r.input_payload->>'sourceVersion' THEN
   UPDATE public.application_package_runs SET status='superseded' WHERE id=r.id;
   settled:=public.application_package_finish_run(p_run_id,p_worker_id,p_fence,p_result,'{}',p.phase,p.status,p.next_action,NULL,p_error_code,p_cost_usd);
   IF r.revision=p.current_revision AND p.phase=1 AND NOT EXISTS (SELECT 1 FROM public.application_package_runs WHERE package_id=p.id AND revision=p.current_revision AND status IN ('queued','running')) THEN
     UPDATE public.application_packages SET status='requires_input',next_action='answer_questions',version=version+1,updated_at=now() WHERE id=p.id;
   END IF;
   RETURN settled;
 END IF;
 IF p_error_code IS NOT NULL THEN
   RETURN public.application_package_finish_run(p_run_id,p_worker_id,p_fence,p_result,'{}',1,'failed','review_error',NULL,p_error_code,p_cost_usd);
 END IF;
 proposal:=p_result->'proposal';
 IF jsonb_typeof(proposal)<>'object' OR jsonb_typeof(proposal->'facts')<>'array' THEN RAISE EXCEPTION 'invalid_dialog_proposal'; END IF;
 -- Hash is computed from the complete server-validated JSON; client never provides a proposal.
 proposal:=proposal||jsonb_build_object('sourceVersion',item->'sourceVersion','contextHash',p_result->'contextHash','hash',encode(extensions.digest(convert_to(jsonb_build_object('key',key,'sourceVersion',item->'sourceVersion','contextHash',p_result->'contextHash','proposal',proposal)::text,'UTF8'),'sha256'),'hex'));
 item:=item||jsonb_build_object('proposal',proposal,'acceptedHash',NULL);
 SELECT jsonb_agg(CASE WHEN value->>'key'=key THEN item ELSE value END) INTO v_items FROM jsonb_array_elements(p.workflow->'dialog'->'items');
 SELECT COALESCE(jsonb_agg(value),'[]') INTO v_facts FROM jsonb_array_elements(COALESCE(p.workflow->'factChanges','[]'))
   WHERE value->>'answerKey'<>key OR value->>'status'<>'pending';
 SELECT v_facts||COALESCE(jsonb_agg(value||jsonb_build_object('status','pending')),'[]') INTO v_facts FROM jsonb_array_elements(proposal->'facts');
 RETURN public.application_package_finish_run(p_run_id,p_worker_id,p_fence,p_result,
 jsonb_build_object('dialog',(p.workflow->'dialog')||jsonb_build_object('items',v_items,'finalizedHash',NULL),'factChanges',v_facts),
 1,'requires_input','answer_questions',NULL,NULL,p_cost_usd);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_finish_dialog(uuid,uuid,bigint,jsonb,jsonb,integer,text,text,jsonb,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_finish_dialog(uuid,uuid,bigint,jsonb,jsonb,integer,text,text,jsonb,text,numeric) TO service_role;
