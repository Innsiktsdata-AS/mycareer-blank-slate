ALTER POLICY "Anyone can insert access signup" ON public.result_access_signups
  WITH CHECK (
    email IS NOT NULL
    AND email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
    AND length(email) <= 254
    AND access_token IS NULL
    AND access_granted_at IS NULL
  );

DO $mig$
DECLARE
  v_def text;
  v_new text;
BEGIN
  -- register_lead: innlogget bruker kan bare skrive egne rader
  v_def := pg_get_functiondef('public.register_lead(uuid, text, smallint, text, text, uuid)'::regprocedure);
  v_new := regexp_replace(
    v_def,
    'BEGIN\s+SELECT \* INTO existing',
    E'BEGIN\n  IF coalesce(auth.role(), ''service_role'') <> ''service_role'' AND auth.uid() IS DISTINCT FROM p_user_id THEN\n    RAISE EXCEPTION ''Ingen tilgang'' USING ERRCODE = ''42501'';\n  END IF;\n  SELECT * INTO existing');
  IF v_new = v_def THEN RAISE EXCEPTION 'register_lead: fant ikke innsettingspunktet'; END IF;
  EXECUTE v_new;

  -- internal_ai_get_cv_generation: innlogget bruker får bare egne genereringer
  v_def := pg_get_functiondef('public.internal_ai_get_cv_generation(uuid, uuid)'::regprocedure);
  v_new := regexp_replace(
    v_def,
    'BEGIN\s+SELECT \* INTO v_job',
    E'BEGIN\n  IF coalesce(auth.role(), ''service_role'') <> ''service_role'' AND auth.uid() IS DISTINCT FROM p_user_id THEN\n    RETURN jsonb_build_object(''ok'', false, ''error_code'', ''not_found'');\n  END IF;\n  SELECT * INTO v_job');
  IF v_new = v_def THEN RAISE EXCEPTION 'internal_ai_get_cv_generation: fant ikke innsettingspunktet'; END IF;
  EXECUTE v_new;

  -- cv_review_basis_reconcile: krever eier eller tjenestekall
  v_def := pg_get_functiondef('public.cv_review_basis_reconcile(uuid)'::regprocedure);
  v_new := replace(
    v_def,
    'if auth.uid() is not null and auth.uid() <> v_user then',
    'if coalesce(auth.role(), ''service_role'') <> ''service_role'' and auth.uid() is distinct from v_user then');
  IF v_new = v_def THEN RAISE EXCEPTION 'cv_review_basis_reconcile: fant ikke kontrollen'; END IF;
  EXECUTE v_new;
END
$mig$;

REVOKE ALL ON FUNCTION public.cv_review_basis_reconcile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cv_review_basis_reconcile(uuid) TO authenticated, service_role;