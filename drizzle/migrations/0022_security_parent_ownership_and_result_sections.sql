CREATE OR REPLACE FUNCTION public.career_atom_promote_parse_candidate(p_candidate_id uuid, p_atom jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cand public.cv_parse_candidates%ROWTYPE;
  v_atom_id uuid;
  v_parent_id uuid := NULLIF(p_atom ->> 'parent_atom_id','')::uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'ikke pålogget';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_candidate_id::text, 42));

  SELECT * INTO v_cand
    FROM public.cv_parse_candidates
   WHERE id = p_candidate_id AND user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found', 'atom_id', NULL);
  END IF;

  IF v_cand.promoted_atom_id IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_promoted',
                              'atom_id', v_cand.promoted_atom_id);
  END IF;

  SELECT id INTO v_atom_id
    FROM public.career_atoms
   WHERE (structured_data ->> 'parse_candidate_id') = p_candidate_id::text
     AND user_id = v_uid
   LIMIT 1;

  IF v_atom_id IS NOT NULL THEN
    UPDATE public.cv_parse_candidates
       SET status = 'bekreftet',
           resolved_atom_type = COALESCE(resolved_atom_type, suggested_atom_type),
           promoted_atom_id = v_atom_id,
           reviewed_at = COALESCE(reviewed_at, pg_catalog.now()),
           updated_at = pg_catalog.now()
     WHERE id = p_candidate_id;
    RETURN jsonb_build_object('status', 'already_promoted', 'atom_id', v_atom_id);
  END IF;

  -- Overordnet oppføring må tilhøre samme bruker.
  IF v_parent_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.career_atoms
     WHERE id = v_parent_id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'overordnet oppføring finnes ikke' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.career_atoms (
    user_id, atom_kind, atom_type, content_no, source_type, source_ref,
    source_quote, confidence, parent_atom_id, structured_data, is_active
  ) VALUES (
    v_uid,
    COALESCE(p_atom ->> 'atom_kind', 'evidens'),
    p_atom ->> 'atom_type',
    p_atom ->> 'content_no',
    COALESCE(p_atom ->> 'source_type', 'cv_import'),
    p_atom ->> 'source_ref',
    p_atom ->> 'source_quote',
    COALESCE(p_atom ->> 'confidence', 'imported'),
    v_parent_id,
    pg_catalog.jsonb_set(
      COALESCE(p_atom -> 'structured_data', '{}'::jsonb),
      '{parse_candidate_id}', pg_catalog.to_jsonb(p_candidate_id::text), true),
    true
  )
  RETURNING id INTO v_atom_id;

  RETURN jsonb_build_object('status', 'promoted', 'atom_id', v_atom_id);
END;
$function$;

DROP POLICY IF EXISTS "Anyone can read sections" ON public.result_sections;
REVOKE SELECT ON public.result_sections FROM anon;