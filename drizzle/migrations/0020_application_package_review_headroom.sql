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
-- Local real-profile tests exhausted output on both shortening and claim review.
-- Preserve the old profiles for audit and activate bounded task-specific v2 profiles.
UPDATE ai.model_profiles SET is_active=false
WHERE task_key IN ('application_package_rewrite','application_package_claim_review');
--> statement-breakpoint
INSERT INTO ai.model_profiles(profile_key,task_key,model_id,prompt_version,max_tokens,request_options,capabilities,cost_tier,is_active)
VALUES
('application_package_rewrite_v2','application_package_rewrite','claude-sonnet-5-5','1.1.0',8000,
'{"thinking":{"type":"adaptive"},"output_config":{"effort":"low"}}',
'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}','standard',true),
('application_package_claim_review_v2','application_package_claim_review','claude-sonnet-5-5','1.1.0',12000,
'{"thinking":{"type":"adaptive"},"output_config":{"effort":"medium"}}',
'{"supportsTemperature":false,"supportsTopP":false,"supportsTopK":false,"supportsThinking":true,"supportsPrefill":false}','standard',true)
ON CONFLICT(profile_key) DO UPDATE SET max_tokens=EXCLUDED.max_tokens,request_options=EXCLUDED.request_options,prompt_version=EXCLUDED.prompt_version,is_active=true;

--> statement-breakpoint
-- Allow the multi-step dialogue and document checks within the same USD budget.
-- Existing receipts, per-step attempt limits and the dollar cap are preserved.
CREATE OR REPLACE FUNCTION public.application_package_reserve(p_run_id uuid,p_worker_id uuid,p_fence bigint,p_amount numeric,p_profile_snapshot jsonb)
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
 IF p.model_calls>=32 OR p.spent_usd+p.reserved_usd+p_amount>p.budget_usd THEN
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
