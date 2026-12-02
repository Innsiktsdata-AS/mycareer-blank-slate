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
-- New package workflow only. Existing general-CV task profiles remain unchanged.
CREATE TABLE public.application_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid REFERENCES public.applications(id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'tailored' CHECK (purpose IN ('tailored','general')),
  CHECK ((purpose='general' AND application_id IS NULL) OR (purpose='tailored' AND application_id IS NOT NULL)),
  current_revision integer NOT NULL DEFAULT 0 CHECK (current_revision >= 0),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  phase integer NOT NULL DEFAULT 0 CHECK (phase BETWEEN 0 AND 4),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','running','requires_input','ready_for_review','completed','failed')),
  next_action text NOT NULL DEFAULT 'save_intake',
  intake jsonb,
  workflow jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(workflow) = 'object'),
  budget_usd numeric(12,6) NOT NULL DEFAULT 2 CHECK (budget_usd > 0 AND budget_usd <= 10),
  spent_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (spent_usd >= 0),
  reserved_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (reserved_usd >= 0),
  model_calls integer NOT NULL DEFAULT 0 CHECK (model_calls >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, application_id), UNIQUE (id,user_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX application_packages_one_general_per_user ON public.application_packages(user_id) WHERE purpose='general';
--> statement-breakpoint
CREATE TABLE public.application_package_revisions (
  package_id uuid NOT NULL, user_id uuid NOT NULL, revision integer NOT NULL CHECK (revision > 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  snapshot_hash text NOT NULL CHECK (snapshot_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (package_id,revision), UNIQUE (package_id,user_id,revision),
  FOREIGN KEY (package_id,user_id) REFERENCES public.application_packages(id,user_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.application_package_commands (
  package_id uuid NOT NULL, user_id uuid NOT NULL, operation_key text NOT NULL,
  payload_hash text NOT NULL, result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (package_id,operation_key),
  FOREIGN KEY (package_id,user_id) REFERENCES public.application_packages(id,user_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE public.application_package_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL, user_id uuid NOT NULL, revision integer NOT NULL,
  step text NOT NULL CHECK (step IN ('ad_analysis','matching','questions','company_research','cv','claim_review','assessment','letter','rewrite','fact_changes')),
  operation_key text NOT NULL,
  input_payload jsonb NOT NULL CHECK (jsonb_typeof(input_payload) = 'object'),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','superseded','cancelled')),
  attempt integer NOT NULL DEFAULT 0 CHECK (attempt BETWEEN 0 AND 2),
  worker_id uuid, lease_until timestamptz, fence bigint NOT NULL DEFAULT 0,
  reserved_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (reserved_usd >= 0),
  spent_usd numeric(12,6) NOT NULL DEFAULT 0 CHECK (spent_usd >= 0),
  profile_snapshot jsonb, model_run_id uuid REFERENCES ai.model_runs(id), result jsonb, error_code text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_id,revision,step,operation_key),
  FOREIGN KEY (package_id,user_id,revision) REFERENCES public.application_package_revisions(package_id,user_id,revision) ON DELETE CASCADE
);
CREATE INDEX application_package_runs_ready_idx ON public.application_package_runs(status,created_at) WHERE status IN ('queued','running');
--> statement-breakpoint
CREATE TABLE public.application_package_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL, user_id uuid NOT NULL, revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('cv','letter','assessment','export')),
  document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  approved_at timestamptz, approved_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_id,revision,kind,content_hash),
  FOREIGN KEY (package_id,user_id,revision) REFERENCES public.application_package_revisions(package_id,user_id,revision) ON DELETE CASCADE,
  CHECK ((approved_at IS NULL AND approved_hash IS NULL) OR (approved_at IS NOT NULL AND approved_hash = content_hash))
);
--> statement-breakpoint
CREATE TABLE public.application_package_fact_receipts (
  package_id uuid NOT NULL, user_id uuid NOT NULL, fact_key text NOT NULL,
  fact_hash text NOT NULL, atom_id uuid REFERENCES public.career_atoms(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (package_id,fact_key),
  FOREIGN KEY (package_id,user_id) REFERENCES public.application_packages(id,user_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE FUNCTION public.application_package_artifact_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NEW.document_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.documents d WHERE d.id=NEW.document_id AND d.user_id=NEW.user_id
  ) THEN RAISE EXCEPTION 'package_document_owner_mismatch'; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.application_package_artifact_owner() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER application_package_artifact_owner BEFORE INSERT OR UPDATE ON public.application_package_artifacts FOR EACH ROW EXECUTE FUNCTION public.application_package_artifact_owner();
--> statement-breakpoint
CREATE FUNCTION public.application_package_revision_immutable()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN RAISE EXCEPTION 'package_revision_immutable'; END;
$$;
REVOKE ALL ON FUNCTION public.application_package_revision_immutable() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER application_package_revision_immutable BEFORE UPDATE ON public.application_package_revisions FOR EACH ROW EXECUTE FUNCTION public.application_package_revision_immutable();
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['application_packages','application_package_revisions','application_package_commands','application_package_runs','application_package_artifacts','application_package_fact_receipts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
    -- Internal job input/model metadata is service-only. Only sanitized status crosses the API.
    IF t NOT IN ('application_package_runs','application_package_commands') THEN
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
      EXECUTE format('CREATE POLICY owner_reads_package ON public.%I FOR SELECT TO authenticated USING ((select auth.uid())=user_id)',t);
    END IF;
  END LOOP;
END; $$;
--> statement-breakpoint
CREATE FUNCTION public.application_package_create(p_user_id uuid,p_application_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE p public.application_packages%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.applications a WHERE a.id=p_application_id AND a.user_id=p_user_id) THEN
    RAISE EXCEPTION 'package_application_not_found';
  END IF;
  INSERT INTO public.application_packages(user_id,application_id) VALUES(p_user_id,p_application_id)
    ON CONFLICT (user_id,application_id) DO NOTHING;
  SELECT * INTO STRICT p FROM public.application_packages WHERE user_id=p_user_id AND application_id=p_application_id;
  RETURN to_jsonb(p);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_create(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_create(uuid,uuid) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_apply_command(
 p_package_id uuid,p_user_id uuid,p_expected_version integer,p_operation_key text,p_payload_hash text,
 p_patch jsonb,p_snapshot jsonb,p_snapshot_hash text,p_enqueue jsonb DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE p public.application_packages%ROWTYPE; receipt public.application_package_commands%ROWTYPE; v_revision integer; v_result jsonb;
BEGIN
  SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'package_not_found'; END IF;
  SELECT * INTO receipt FROM public.application_package_commands WHERE package_id=p.id AND operation_key=p_operation_key;
  IF receipt.package_id IS NOT NULL THEN
    IF receipt.payload_hash<>p_payload_hash THEN RAISE EXCEPTION 'package_idempotency_conflict'; END IF;
    RETURN receipt.result;
  END IF;
  IF p.version<>p_expected_version THEN RAISE EXCEPTION 'package_version_conflict'; END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('intake','workflow','phase','status','next_action')) THEN
    RAISE EXCEPTION 'package_invalid_patch';
  END IF;
  v_revision:=p.current_revision;
  IF p_snapshot IS NOT NULL THEN
    v_revision:=v_revision+1;
    INSERT INTO public.application_package_revisions(package_id,user_id,revision,snapshot,snapshot_hash)
      VALUES(p.id,p.user_id,v_revision,p_snapshot,p_snapshot_hash);
    UPDATE public.application_package_runs SET status='superseded',updated_at=now()
      WHERE package_id=p.id AND revision<>v_revision AND status IN ('queued','running');
  END IF;
  UPDATE public.application_packages SET
    intake=CASE WHEN p_patch?'intake' THEN p_patch->'intake' ELSE intake END,
    workflow=CASE WHEN p_patch?'workflow' THEN p_patch->'workflow' ELSE workflow END,
    phase=CASE WHEN p_patch?'phase' THEN (p_patch->>'phase')::integer ELSE phase END,
    status=COALESCE(p_patch->>'status',status),next_action=COALESCE(p_patch->>'next_action',next_action),
    current_revision=v_revision,version=version+1,updated_at=now()
    WHERE id=p.id RETURNING to_jsonb(application_packages.*) INTO v_result;
  INSERT INTO public.application_package_commands(package_id,user_id,operation_key,payload_hash,result)
    VALUES(p.id,p.user_id,p_operation_key,p_payload_hash,v_result);
  IF p_enqueue IS NOT NULL THEN
    PERFORM public.application_package_enqueue(p.id,p.user_id,v_revision,p_enqueue->>'step',p_operation_key||'-first',COALESCE(p_enqueue->'input','{}'::jsonb));
  END IF;
  RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.application_package_apply_command(uuid,uuid,integer,text,text,jsonb,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_apply_command(uuid,uuid,integer,text,text,jsonb,jsonb,text,jsonb) TO service_role;

--> statement-breakpoint
-- Package-specific model profiles; existing task keys are not modified.
INSERT INTO ai.model_profiles(profile_key,task_key,model_id,prompt_version,max_tokens,request_options,capabilities,cost_tier,is_active) VALUES
('application_package_ad_analysis_v1','application_package_ad_analysis','claude-haiku-5-5','1.0.0',8000,'{"thinking":{"type":"disabled"},"output_config":{"effort":"low"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'cheap',true),
('application_package_matching_v1','application_package_matching','claude-sonnet-5-5','1.0.0',6000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_questions_v1','application_package_questions','claude-sonnet-5-5','1.0.0',4000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_company_research_v1','application_package_company_research','claude-haiku-5-5','1.0.0',5000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_cv_v1','application_package_cv','claude-sonnet-5-5','1.0.0',14000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"high"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_claim_review_v1','application_package_claim_review','claude-sonnet-5-5','1.0.0',8000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"high"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_assessment_v1','application_package_assessment','claude-opus-5-5','1.0.0',6000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'expensive',true),
('application_package_letter_v1','application_package_letter','claude-sonnet-5-5','1.0.0',5000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true),
('application_package_rewrite_v1','application_package_rewrite','claude-sonnet-5-5','1.0.0',8000,'{"thinking":{"type":"adaptive"},"output_config":{"effort":"high"}}'::jsonb,'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}'::jsonb,'standard',true)
ON CONFLICT(profile_key) DO NOTHING;
--> statement-breakpoint
CREATE FUNCTION public.application_package_enqueue(p_package_id uuid,p_user_id uuid,p_revision integer,p_step text,p_operation_key text,p_input jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE p public.application_packages%ROWTYPE; v_id uuid;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'package_not_found'; END IF;
 IF p.current_revision<>p_revision THEN RAISE EXCEPTION 'package_revision_conflict'; END IF;
 INSERT INTO public.application_package_runs(package_id,user_id,revision,step,operation_key,input_payload)
  VALUES(p.id,p.user_id,p_revision,p_step,p_operation_key,p_input)
  ON CONFLICT(package_id,revision,step,operation_key) DO NOTHING RETURNING id INTO v_id;
 IF v_id IS NULL THEN SELECT id INTO v_id FROM public.application_package_runs
  WHERE package_id=p.id AND revision=p_revision AND step=p_step AND operation_key=p_operation_key; END IF;
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.application_package_enqueue(uuid,uuid,integer,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_enqueue(uuid,uuid,integer,text,text,jsonb) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_claim(p_worker_id uuid,p_package_id uuid DEFAULT NULL,p_user_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.application_package_runs%ROWTYPE; p public.application_packages%ROWTYPE;
BEGIN
 SELECT jobs.* INTO r FROM public.application_package_runs jobs
 JOIN public.application_packages packs ON packs.id=jobs.package_id AND packs.user_id=jobs.user_id
 WHERE packs.current_revision=jobs.revision
  AND (p_package_id IS NULL OR jobs.package_id=p_package_id)
  AND (p_user_id IS NULL OR jobs.user_id=p_user_id)
  AND (jobs.status='queued' OR (jobs.status='running' AND COALESCE(jobs.lease_until,'-infinity'::timestamptz)<now()))
 ORDER BY jobs.created_at,jobs.id LIMIT 1 FOR UPDATE OF packs,jobs SKIP LOCKED;
 IF r.id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO p FROM public.application_packages WHERE id=r.package_id;
 -- An abandoned request is not assumed free. Its reservation becomes conservative spend.
 IF r.reserved_usd>0 THEN
  UPDATE ai.model_runs SET status='failed',error_code='lease_expired_outcome_unknown',cost_usd=r.reserved_usd,cost_complete=false,finished_at=now() WHERE id=r.model_run_id AND status='running';
  UPDATE public.application_packages SET spent_usd=spent_usd+r.reserved_usd,reserved_usd=GREATEST(0,reserved_usd-r.reserved_usd) WHERE id=p.id;
  UPDATE public.application_package_runs SET spent_usd=spent_usd+r.reserved_usd,reserved_usd=0 WHERE id=r.id;
 END IF;
 IF r.attempt>=2 THEN
  UPDATE public.application_package_runs SET status='failed',error_code='attempts_exhausted',updated_at=now() WHERE id=r.id;
  UPDATE public.application_packages SET status='failed',next_action='review_error',version=version+1,updated_at=now() WHERE id=p.id;
  RETURN NULL;
 END IF;
 UPDATE public.application_package_runs SET status='running',attempt=attempt+1,
  worker_id=p_worker_id,fence=fence+1,lease_until=now()+interval '5 minutes',reserved_usd=0,updated_at=now()
  WHERE id=r.id RETURNING * INTO r;
 RETURN to_jsonb(r);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_claim(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_claim(uuid,uuid,uuid) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_reserve(p_run_id uuid,p_worker_id uuid,p_fence bigint,p_amount numeric,p_profile_snapshot jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.application_package_runs%ROWTYPE; p public.application_packages%ROWTYPE; v_package uuid; v_model_run uuid;
BEGIN
 SELECT package_id INTO v_package FROM public.application_package_runs WHERE id=p_run_id;
 SELECT * INTO p FROM public.application_packages WHERE id=v_package FOR UPDATE;
 SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id FOR UPDATE;
 IF r.id IS NULL OR r.status<>'running' OR r.worker_id IS DISTINCT FROM p_worker_id OR r.fence<>p_fence OR r.lease_until<=now() THEN
  RETURN jsonb_build_object('status','stale_lease');
 END IF;
 IF p.current_revision<>r.revision THEN RETURN jsonb_build_object('status','superseded'); END IF;
 IF r.reserved_usd>0 THEN RETURN jsonb_build_object('status','already_reserved'); END IF;
 IF p_amount IS NULL OR p_amount<=0 OR jsonb_typeof(p_profile_snapshot)<>'object' THEN RAISE EXCEPTION 'invalid_reservation'; END IF;
 IF p.model_calls>=24 OR p.spent_usd+p.reserved_usd+p_amount>p.budget_usd THEN
  RETURN jsonb_build_object('status','budget_exceeded');
 END IF;
 UPDATE public.application_packages SET reserved_usd=reserved_usd+p_amount,model_calls=model_calls+1,updated_at=now() WHERE id=p.id;
 IF p_profile_snapshot?'modelId' THEN
  INSERT INTO ai.model_runs(correlation_id,user_id,profile_id,profile_snapshot,task_key,model_id,api_version,status,estimated_cost_usd)
  VALUES(r.id,r.user_id,(p_profile_snapshot->>'profileId')::uuid,p_profile_snapshot||jsonb_build_object('attempt',r.attempt,'package_id',r.package_id),p_profile_snapshot->>'taskKey',p_profile_snapshot->>'modelId','2023-06-01','running',p_amount) RETURNING id INTO v_model_run;
 END IF;
 UPDATE public.application_package_runs SET model_run_id=v_model_run,reserved_usd=p_amount,profile_snapshot=p_profile_snapshot,updated_at=now() WHERE id=r.id;
 RETURN jsonb_build_object('status','reserved');
END; $$;
REVOKE ALL ON FUNCTION public.application_package_reserve(uuid,uuid,bigint,numeric,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_reserve(uuid,uuid,bigint,numeric,jsonb) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_finish_run(
 p_run_id uuid,p_worker_id uuid,p_fence bigint,p_result jsonb,p_workflow_patch jsonb,
 p_phase integer,p_status text,p_next_action text,p_next jsonb,p_error_code text,p_cost_usd numeric
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE r public.application_package_runs%ROWTYPE; p public.application_packages%ROWTYPE; v_package uuid; v_cost numeric;
BEGIN
 SELECT package_id INTO v_package FROM public.application_package_runs WHERE id=p_run_id;
 SELECT * INTO p FROM public.application_packages WHERE id=v_package FOR UPDATE;
 SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id FOR UPDATE;
 IF r.id IS NULL THEN RETURN jsonb_build_object('status','not_found'); END IF;
 IF r.status='completed' AND r.worker_id=p_worker_id AND r.fence=p_fence THEN RETURN jsonb_build_object('status','completed','result',r.result); END IF;
 IF r.worker_id IS DISTINCT FROM p_worker_id OR r.fence<>p_fence OR r.status NOT IN ('running','superseded') THEN RETURN jsonb_build_object('status','stale_lease'); END IF;
 IF p_cost_usd IS NOT NULL AND p_cost_usd<0 THEN RAISE EXCEPTION 'invalid_cost'; END IF;
 v_cost:=COALESCE(p_cost_usd,r.reserved_usd);
 UPDATE public.application_packages SET reserved_usd=GREATEST(0,reserved_usd-r.reserved_usd),spent_usd=spent_usd+v_cost WHERE id=p.id;
 UPDATE public.application_package_runs SET reserved_usd=0,spent_usd=spent_usd+v_cost,lease_until=NULL,updated_at=now() WHERE id=r.id;
 UPDATE ai.model_runs SET status=CASE WHEN p_error_code IS NULL THEN 'succeeded' ELSE 'failed' END,error_code=p_error_code,
 request_id=p_result->'modelReceipt'->>'requestId', input_tokens=(p_result->'modelReceipt'->'usage'->>'inputTokens')::integer,
 output_tokens=(p_result->'modelReceipt'->'usage'->>'outputTokens')::integer,cache_read_tokens=(p_result->'modelReceipt'->'usage'->>'cacheReadTokens')::integer,
 cache_write_tokens=(p_result->'modelReceipt'->'usage'->>'cacheWriteTokens')::integer,duration_ms=(p_result->'modelReceipt'->>'durationMs')::integer,
 cost_usd=v_cost,cost_complete=p_cost_usd IS NOT NULL,finished_at=now() WHERE id=r.model_run_id;

 IF p.current_revision<>r.revision OR r.status='superseded' THEN
  UPDATE public.application_package_runs SET status='superseded' WHERE id=r.id;
  RETURN jsonb_build_object('status','superseded');
 END IF;
 IF p_workflow_patch IS NULL OR jsonb_typeof(p_workflow_patch)<>'object' THEN RAISE EXCEPTION 'invalid_workflow_patch'; END IF;
 UPDATE public.application_package_runs SET status=CASE WHEN p_error_code IS NULL THEN 'completed' ELSE 'failed' END,
  result=p_result,error_code=p_error_code WHERE id=r.id;
 UPDATE public.application_packages SET workflow=workflow||p_workflow_patch,phase=p_phase,status=p_status,
  next_action=p_next_action,version=version+1,updated_at=now() WHERE id=p.id;
 IF p_next IS NOT NULL AND p_error_code IS NULL THEN
  PERFORM public.application_package_enqueue(p.id,p.user_id,r.revision,p_next->>'step',r.id::text||'-next',COALESCE(p_next->'input','{}'::jsonb));
 END IF;
 RETURN jsonb_build_object('status',CASE WHEN p_error_code IS NULL THEN 'completed' ELSE 'failed' END,'result',p_result);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_finish_run(uuid,uuid,bigint,jsonb,jsonb,integer,text,text,jsonb,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_finish_run(uuid,uuid,bigint,jsonb,jsonb,integer,text,text,jsonb,text,numeric) TO service_role;
--> statement-breakpoint
-- Reuse the existing document block store. Package job requirements are not person UUID atoms.
ALTER TABLE public.cv_document_blocks ADD COLUMN IF NOT EXISTS package_requirement_ids text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.cv_document_blocks ADD COLUMN IF NOT EXISTS user_locked boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE FUNCTION public.application_package_confirm_facts(
 p_package_id uuid,p_user_id uuid,p_expected_version integer,p_operation_key text,p_payload_hash text,p_changes jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE p public.application_packages%ROWTYPE; cmd public.application_package_commands%ROWTYPE;
 c jsonb; f jsonb; original jsonb; changed jsonb; v_workflow jsonb; v_atom uuid; v_parent uuid; parent_type text;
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
   IF f->>'atomType' NOT IN ('role','achievement','metric','education','certification','course','project','volunteer','language') THEN RAISE EXCEPTION 'invalid_fact_type'; END IF;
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
    OR (f->>'atomType'='achievement' AND parent_type IS DISTINCT FROM 'role')
    OR (f->>'atomType'='metric' AND parent_type IS DISTINCT FROM 'achievement') THEN RAISE EXCEPTION 'invalid_fact_hierarchy'; END IF;
   SELECT * INTO receipt FROM public.application_package_fact_receipts WHERE package_id=p.id AND fact_key=v_key;
   IF receipt.package_id IS NOT NULL THEN
    IF receipt.fact_hash<>v_hash THEN RAISE EXCEPTION 'fact_confirmation_conflict'; END IF;
    IF receipt.atom_id IS NULL THEN RAISE EXCEPTION 'confirmed_fact_no_longer_available'; END IF;
    v_atom:=receipt.atom_id;
   ELSE
    INSERT INTO public.career_atoms(user_id,atom_kind,atom_type,content_no,parent_atom_id,structured_data,
      source_type,source_ref,source_quote,confidence,attestation,user_confirmed,is_active,event_start,event_end,event_precision)
    VALUES(p.user_id,'evidens',f->>'atomType',f->>'content',v_parent,
      COALESCE(f->'structuredData','{}'::jsonb)||jsonb_build_object('is_estimate',COALESCE((f->>'isEstimate')::boolean,false),'origin','application_package','package_id',p.id,'answer_key',f->>'answerKey'),
      'user_input','application_package:'||p.id::text||':'||v_key,
      COALESCE(f->>'sourceQuote','')||E'\nBekreftet av bruker: '||(f->>'content'),
      'verified','selvrapportert',true,true,NULLIF(f->>'eventStart','')::date,NULLIF(f->>'eventEnd','')::date,NULLIF(f->>'eventPrecision',''))
    RETURNING id INTO v_atom;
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
   CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(v_workflow->'factChanges') q WHERE q->>'status'='pending') THEN 'confirm_facts' ELSE 'generate_cv' END),NULL,NULL,NULL);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_confirm_facts(uuid,uuid,integer,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_confirm_facts(uuid,uuid,integer,text,text,jsonb) TO service_role;
--> statement-breakpoint
-- One transaction: immutable document version, existing block store, artifact and job receipt.
CREATE FUNCTION public.application_package_store_document(
 p_package_id uuid,p_user_id uuid,p_expected_version integer,p_kind text,p_hash text,p_blocks jsonb,p_metadata jsonb,
 p_run_id uuid DEFAULT NULL,p_worker_id uuid DEFAULT NULL,p_fence bigint DEFAULT NULL,p_cost_usd numeric DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE; r public.application_package_runs%ROWTYPE; a public.application_package_artifacts%ROWTYPE;
 v_doc uuid; v_group uuid; v_version integer; b jsonb; n integer:=0; v_text text; v_result jsonb;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'package_not_found'; END IF;
 IF p_run_id IS NOT NULL THEN
  SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id AND package_id=p.id FOR UPDATE;
  IF r.status='completed' AND r.worker_id=p_worker_id AND r.fence=p_fence THEN RETURN r.result; END IF;
  IF r.worker_id IS DISTINCT FROM p_worker_id OR r.fence IS DISTINCT FROM p_fence OR r.status<>'running' OR r.lease_until<=now() OR r.revision<>p.current_revision THEN RAISE EXCEPTION 'stale_lease'; END IF;
 ELSE
  IF p.version<>p_expected_version THEN RAISE EXCEPTION 'package_version_conflict'; END IF;
 END IF;
 IF p_kind NOT IN ('cv','letter') OR p_hash !~ '^[0-9a-f]{64}$' OR jsonb_typeof(p_blocks)<>'array' OR jsonb_array_length(p_blocks)=0 THEN RAISE EXCEPTION 'invalid_document'; END IF;
 SELECT * INTO a FROM public.application_package_artifacts WHERE package_id=p.id AND revision=p.current_revision AND kind=p_kind AND content_hash=p_hash;
 IF a.id IS NOT NULL THEN RETURN jsonb_build_object('documentId',a.document_id,'contentHash',p_hash); END IF;
 SELECT count(*)+1 INTO v_version FROM public.application_package_artifacts WHERE package_id=p.id AND kind=p_kind;
 SELECT d.document_group_id INTO v_group FROM public.application_package_artifacts x JOIN public.documents d ON d.id=x.document_id WHERE x.package_id=p.id AND x.kind=p_kind ORDER BY x.created_at LIMIT 1;
 v_doc:=gen_random_uuid();
 SELECT string_agg(value->>'text',E'\n\n' ORDER BY ord) INTO v_text FROM jsonb_array_elements(p_blocks) WITH ORDINALITY t(value,ord);
 INSERT INTO public.documents(id,user_id,application_id,title,document_type,content_text,version,document_group_id,cv_variant,render_language,source_context)
 VALUES(v_doc,p.user_id,p.application_id,CASE WHEN p_kind='cv' THEN 'Tilpasset CV' ELSE 'Søknadsbrev' END,
 CASE WHEN p_kind='cv' THEN 'cv'::public.document_type ELSE 'søknadsbrev'::public.document_type END,
 v_text,v_version,COALESCE(v_group,v_doc),CASE WHEN p_kind='cv' THEN 'tilpasset' ELSE NULL END,p.intake->>'language','application_package');
 FOR b IN SELECT value FROM jsonb_array_elements(p_blocks) LOOP
  INSERT INTO public.cv_document_blocks(document_id,user_id,block_id,section,ordinal,text,supporting_atom_ids,package_requirement_ids,user_locked,source_snapshot_hash)
  VALUES(v_doc,p.user_id,b->>'id',b->>'section',n,b->>'text',ARRAY(SELECT jsonb_array_elements_text(b->'factIds')::uuid),ARRAY(SELECT jsonb_array_elements_text(b->'requirementIds')),COALESCE((b->>'locked')::boolean,false),p_hash);
  n:=n+1;
 END LOOP;
 INSERT INTO public.application_package_artifacts(package_id,user_id,revision,kind,document_id,content_hash,metadata)
 VALUES(p.id,p.user_id,p.current_revision,p_kind,v_doc,p_hash,COALESCE(p_metadata,'{}'::jsonb)||jsonb_build_object('version',v_version,'assessed',false,'issues',jsonb_build_array(jsonb_build_object('code','review_required','message','Dokumentet må kontrolleres.','blocking',true))));
 v_result:=jsonb_build_object('documentId',v_doc,'contentHash',p_hash,'modelReceipt',p_metadata->'modelReceipt');
 IF p_run_id IS NOT NULL THEN
  PERFORM public.application_package_finish_run(p_run_id,p_worker_id,p_fence,v_result,(jsonb_build_object(p_kind||'DocumentId',v_doc)||CASE WHEN p_kind='cv' THEN '{"letterDocumentId":null}'::jsonb ELSE '{}'::jsonb END),CASE WHEN p_kind='cv' THEN 2 ELSE 4 END,'running','wait',jsonb_build_object('step','claim_review','input',v_result),NULL,p_cost_usd);
 ELSE
  UPDATE public.application_packages SET workflow=workflow||jsonb_build_object(p_kind||'DocumentId',v_doc)||CASE WHEN p_kind='cv' THEN '{"letterDocumentId":null}'::jsonb ELSE '{}'::jsonb END,version=version+1,status='running',next_action='wait',updated_at=now() WHERE id=p.id;
  PERFORM public.application_package_enqueue(p.id,p.user_id,p.current_revision,'claim_review','edit-'||v_doc::text,v_result);
 END IF;
 RETURN v_result;
END; $$;
REVOKE ALL ON FUNCTION public.application_package_store_document(uuid,uuid,integer,text,text,jsonb,jsonb,uuid,uuid,bigint,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_store_document(uuid,uuid,integer,text,text,jsonb,jsonb,uuid,uuid,bigint,numeric) TO service_role;
--> statement-breakpoint
--> statement-breakpoint
CREATE FUNCTION public.application_package_approve_document(p_package_id uuid,p_user_id uuid,p_document_id uuid,p_hash text,p_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE; a public.application_package_artifacts%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
 SELECT * INTO a FROM public.application_package_artifacts WHERE package_id=p.id AND user_id=p_user_id AND document_id=p_document_id AND content_hash=p_hash AND revision=p_revision FOR UPDATE;
 IF a.id IS NULL OR p.current_revision<>p_revision THEN RAISE EXCEPTION 'package_document_version_conflict'; END IF;
 IF a.approved_at IS NOT NULL THEN RETURN jsonb_build_object('approved',true); END IF;
 IF COALESCE((a.metadata->>'layoutVerified')::boolean,false)=false OR COALESCE((a.metadata->>'assessed')::boolean,false)=false OR NOT (a.metadata?'claims') OR EXISTS(SELECT 1 FROM jsonb_array_elements(a.metadata->'issues') i WHERE COALESCE((i->>'blocking')::boolean,true)) THEN RAISE EXCEPTION 'package_document_not_reviewed'; END IF;
 UPDATE public.application_package_artifacts SET approved_at=now(),approved_hash=content_hash WHERE id=a.id;
 UPDATE public.application_packages SET version=version+1,status='ready_for_review',next_action=CASE WHEN a.kind='cv' THEN 'choose_letter' ELSE 'export' END,updated_at=now() WHERE id=p.id;
 RETURN jsonb_build_object('approved',true);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_approve_document(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_approve_document(uuid,uuid,uuid,text,integer) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_retry(p_package_id uuid,p_user_id uuid,p_run_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE; r public.application_package_runs%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=p_package_id AND user_id=p_user_id FOR UPDATE;
 SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id AND package_id=p.id FOR UPDATE;
 IF r.id IS NULL OR r.revision<>p.current_revision OR r.attempt>=2 THEN RAISE EXCEPTION 'package_retry_unavailable'; END IF;
 IF r.status='queued' THEN RETURN jsonb_build_object('status','queued'); END IF;
 IF r.status<>'failed' THEN RAISE EXCEPTION 'package_retry_unavailable'; END IF;
 UPDATE public.application_package_runs SET status='queued',error_code=NULL,updated_at=now() WHERE id=r.id;
 UPDATE public.application_packages SET status='running',next_action='wait',version=version+1,updated_at=now() WHERE id=p.id;
 RETURN jsonb_build_object('status','queued');
END; $$;
REVOKE ALL ON FUNCTION public.application_package_retry(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_retry(uuid,uuid,uuid) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.application_package_store_review(p_run_id uuid,p_worker_id uuid,p_fence bigint,p_document_id uuid,p_hash text,p_review jsonb,p_cost_usd numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE; r public.application_package_runs%ROWTYPE; a public.application_package_artifacts%ROWTYPE; c jsonb; n integer:=0;
BEGIN
 SELECT * INTO p FROM public.application_packages WHERE id=(SELECT package_id FROM public.application_package_runs WHERE id=p_run_id) FOR UPDATE;
 SELECT * INTO r FROM public.application_package_runs WHERE id=p_run_id FOR UPDATE;
 IF r.status='completed' AND r.worker_id=p_worker_id AND r.fence=p_fence THEN RETURN r.result; END IF;
 IF r.worker_id IS DISTINCT FROM p_worker_id OR r.fence IS DISTINCT FROM p_fence OR r.status<>'running' OR r.lease_until<=now() OR r.revision<>p.current_revision THEN RAISE EXCEPTION 'stale_lease'; END IF;
 SELECT * INTO a FROM public.application_package_artifacts WHERE package_id=p.id AND user_id=p.user_id AND revision=r.revision AND document_id=p_document_id AND content_hash=p_hash FOR UPDATE;
 IF a.id IS NULL THEN RAISE EXCEPTION 'package_document_version_conflict'; END IF;
 IF p_review?'assessment' AND (NOT (a.metadata?'claims') OR EXISTS(SELECT 1 FROM jsonb_array_elements(a.metadata->'issues') i WHERE (i->>'blocking')::boolean)) THEN RAISE EXCEPTION 'package_claim_review_required'; END IF;
 UPDATE public.application_package_artifacts SET metadata=metadata||p_review,approved_at=NULL,approved_hash=NULL WHERE id=a.id;
 IF p_review?'claims' THEN
  DELETE FROM public.cv_document_claims WHERE document_id=p_document_id AND user_id=p.user_id;
  FOR c IN SELECT value FROM jsonb_array_elements(p_review->'claims') LOOP
   n:=n+1;
   INSERT INTO public.cv_document_claims(document_id,user_id,claim_id,block_id,claim_type,value,supporting_atom_ids,verification)
   VALUES(p_document_id,p.user_id,'pkg_'||n::text,c->>'blockId','hard',c->>'text',ARRAY(SELECT jsonb_array_elements_text(c->'factIds')::uuid),CASE WHEN c->>'verdict'='partial' THEN 'partially_supported' ELSE c->>'verdict' END);
  END LOOP;
 END IF;
 RETURN public.application_package_finish_run(p_run_id,p_worker_id,p_fence,jsonb_build_object('documentId',p_document_id,'modelReceipt',p_review->'modelReceipt'),
 CASE WHEN p_review?'assessment' THEN jsonb_build_object('assessment',p_review->'assessment') ELSE '{}'::jsonb END,
 CASE WHEN a.kind='cv' THEN 3 ELSE 4 END,
 CASE WHEN p_review?'claims' AND (COALESCE((p_review->>'repairAllowed')::boolean,false) OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_review->'issues') i WHERE (i->>'blocking')::boolean)) THEN 'running' ELSE 'ready_for_review' END,
 CASE WHEN COALESCE((p_review->>'assessed')::boolean,false) THEN 'approve_document' ELSE 'get_assessment' END,
 CASE WHEN COALESCE((p_review->>'repairAllowed')::boolean,false) THEN jsonb_build_object('step','rewrite','input',jsonb_build_object('documentId',p_document_id,'contentHash',p_hash,'issues',p_review->'issues')) WHEN p_review?'claims' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_review->'issues') i WHERE (i->>'blocking')::boolean) THEN jsonb_build_object('step','assessment','input',jsonb_build_object('documentId',p_document_id,'contentHash',p_hash)) ELSE NULL END,NULL,p_cost_usd);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_store_review(uuid,uuid,bigint,uuid,text,jsonb,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_store_review(uuid,uuid,bigint,uuid,text,jsonb,numeric) TO service_role;

--> statement-breakpoint
CREATE FUNCTION public.application_package_create_general(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE p public.application_packages%ROWTYPE;
BEGIN
 INSERT INTO public.application_packages(user_id,purpose) VALUES(p_user_id,'general') ON CONFLICT (user_id) WHERE purpose='general' DO NOTHING;
 SELECT * INTO STRICT p FROM public.application_packages WHERE user_id=p_user_id AND purpose='general';
 RETURN to_jsonb(p);
END; $$;
REVOKE ALL ON FUNCTION public.application_package_create_general(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.application_package_create_general(uuid) TO service_role;
