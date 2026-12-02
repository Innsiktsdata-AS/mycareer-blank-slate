-- Skjemaeksport for lokale kryssbrukertester av tre databasefunksjoner.
-- Hentet fra produksjonskatalogen 2026-12-02 ca. 21:18 UTC, etter migrasjon
-- 0023_security_owner_checks_and_signup_insert (kode-head 5a734930).
-- Inneholder bare definisjoner: ingen rader, ingen hemmeligheter.
--
-- Hvorfor filen finnes: migrasjon 0023 endrer funksjonene ved å lappe den
-- eksisterende definisjonen i databasen, så den fulle, gjeldende teksten står
-- ikke ordrett i noen migrasjonsfil.
--
-- Forutsetninger lokalt (ikke med her):
--   * rollene anon, authenticated og service_role
--   * auth.uid() og auth.role() som leser request.jwt.claims (som i Supabase)
--   * public.has_role(uuid, public.app_role) og typen public.app_role, som
--     reglene på result_access_signups bruker
--   * MAINTAIN finnes bare i PostgreSQL 17+; fjern ordet på eldre versjoner
--
-- Forenklinger: fremmednøkler, CHECK-regler, indekser og triggere er utelatt.
-- Primær- og unike nøkler står som kommentar under hver tabell.
-- Merk: flere tabeller gir anon fulle tabellrettigheter; tilgangen stoppes av
-- radreglene (ingen regel gjelder anon på disse, bortsett fra innsetting i
-- result_access_signups).

-- ===== Typer =====
CREATE TYPE public.atom_enrichment_batch_status AS ENUM ('open', 'closed', 'cancelled');
CREATE TYPE public.atom_enrichment_proposal_action AS ENUM ('create_atom', 'update_atom', 'merge_atoms', 'deactivate_atom', 'flag_conflict', 'suggest_positioning', 'suggest_narrative', 'suggest_evidence', 'suggest_preference_clarification');
CREATE TYPE public.atom_enrichment_proposal_status AS ENUM ('pending_review', 'approved', 'rejected', 'merged', 'needs_more_context', 'superseded', 'expired');
CREATE TYPE public.document_type AS ENUM ('cv', 'søknadsbrev', 'case_dokument', 'referanseliste', 'annet');

-- ===== Tabeller, radregler =====
CREATE TABLE IF NOT EXISTS public.atom_enrichment_batches (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text,
  notes text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_type text NOT NULL,
  source_id text,
  source_hash text,
  source_table text,
  source_record_id uuid,
  status atom_enrichment_batch_status NOT NULL DEFAULT 'open'::atom_enrichment_batch_status,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  input_signature text,
  normalizer_version text,
  model_run_id uuid
);
-- constraint atom_enrichment_batches_pkey: PRIMARY KEY (id)
ALTER TABLE public.atom_enrichment_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY aeb_delete_own ON public.atom_enrichment_batches AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY aeb_insert_own ON public.atom_enrichment_batches AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));
CREATE POLICY aeb_select_own ON public.atom_enrichment_batches AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY aeb_update_own ON public.atom_enrichment_batches AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.atom_enrichment_proposals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  proposal_action atom_enrichment_proposal_action NOT NULL,
  target_atom_type text NOT NULL,
  target_atom_id uuid,
  target_entity_type text,
  target_entity_id uuid,
  source_type text NOT NULL,
  source_id text,
  source_hash text,
  source_table text,
  source_record_id uuid,
  proposal_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  existing_atom_snapshot jsonb,
  diff jsonb,
  rationale text,
  explanation text,
  confidence numeric,
  inferred boolean NOT NULL DEFAULT true,
  status atom_enrichment_proposal_status NOT NULL DEFAULT 'pending_review'::atom_enrichment_proposal_status,
  reviewed_at timestamp with time zone,
  reviewed_by uuid,
  reviewer_comment text,
  superseded_by_proposal_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  source_import_id uuid,
  normalizer_version text,
  prompt_version text,
  model_run_id uuid,
  applied_atom_id uuid
);
-- constraint atom_enrichment_proposals_pkey: PRIMARY KEY (id)
ALTER TABLE public.atom_enrichment_proposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY aep_delete_own ON public.atom_enrichment_proposals AS PERMISSIVE FOR DELETE TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY aep_insert_own ON public.atom_enrichment_proposals AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM atom_enrichment_batches b
  WHERE ((b.id = atom_enrichment_proposals.batch_id) AND (b.user_id = auth.uid()))))));
CREATE POLICY aep_select_own ON public.atom_enrichment_proposals AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY aep_update_own ON public.atom_enrichment_proposals AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.cv_document_blocks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL,
  user_id uuid NOT NULL,
  block_id text NOT NULL,
  section text NOT NULL,
  ordinal integer NOT NULL DEFAULT 0,
  text text NOT NULL,
  supporting_atom_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  requirement_atom_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  claim_ids text[] NOT NULL DEFAULT '{}'::text[],
  source_snapshot_hash text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  package_requirement_ids text[] NOT NULL DEFAULT '{}'::text[],
  user_locked boolean NOT NULL DEFAULT false
);
-- constraint cv_document_blocks_document_id_block_id_key: UNIQUE (document_id, block_id)
-- constraint cv_document_blocks_pkey: PRIMARY KEY (id)
ALTER TABLE public.cv_document_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own cv blocks" ON public.cv_document_blocks AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.cv_document_claims (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL,
  user_id uuid NOT NULL,
  claim_id text NOT NULL,
  block_id text NOT NULL,
  claim_type text NOT NULL,
  value text NOT NULL,
  supporting_atom_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  verification text NOT NULL DEFAULT 'unsupported'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
-- constraint cv_document_claims_document_id_claim_id_key: UNIQUE (document_id, claim_id)
-- constraint cv_document_claims_pkey: PRIMARY KEY (id)
ALTER TABLE public.cv_document_claims ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own cv claims" ON public.cv_document_claims AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.cv_generation_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  document_group_id uuid NOT NULL,
  job_kind text NOT NULL,
  status text NOT NULL DEFAULT 'queued'::text,
  priority smallint NOT NULL DEFAULT 500,
  profile_id uuid,
  opportunity_id uuid,
  input_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_payload jsonb,
  step_budget_ms integer NOT NULL DEFAULT 90000,
  lease_seconds integer NOT NULL DEFAULT 180,
  attempt_count integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  run_after timestamp with time zone NOT NULL DEFAULT now(),
  locked_by text,
  locked_at timestamp with time zone,
  lease_expires_at timestamp with time zone,
  model_run_id uuid,
  error_code text,
  last_error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  finished_at timestamp with time zone,
  current_step text,
  rewrite_count integer NOT NULL DEFAULT 0,
  document_id uuid,
  step_state jsonb NOT NULL DEFAULT '{}'::jsonb
);
-- constraint cv_generation_jobs_pkey: PRIMARY KEY (id)
ALTER TABLE public.cv_generation_jobs ENABLE ROW LEVEL SECURITY;
-- no policies

CREATE TABLE IF NOT EXISTS public.cv_imports (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  import_type text NOT NULL,
  source_filename text,
  source_file_path text,
  status text NOT NULL DEFAULT 'pending'::text,
  raw_parsed_data jsonb,
  atoms_created_count integer NOT NULL DEFAULT 0,
  atoms_committed_count integer NOT NULL DEFAULT 0,
  error_message text,
  started_at timestamp with time zone NOT NULL DEFAULT now(),
  parsed_at timestamp with time zone,
  committed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  source_document_id uuid
);
-- constraint cv_imports_pkey: PRIMARY KEY (id)
ALTER TABLE public.cv_imports ENABLE ROW LEVEL SECURITY;
CREATE POLICY cv_imports_delete_own ON public.cv_imports AS PERMISSIVE FOR DELETE TO public USING ((auth.uid() = user_id));
CREATE POLICY cv_imports_insert_own ON public.cv_imports AS PERMISSIVE FOR INSERT TO public WITH CHECK ((auth.uid() = user_id));
CREATE POLICY cv_imports_select_own ON public.cv_imports AS PERMISSIVE FOR SELECT TO public USING ((auth.uid() = user_id));
CREATE POLICY cv_imports_update_own ON public.cv_imports AS PERMISSIVE FOR UPDATE TO public USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.cv_parse_candidates (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  import_id uuid NOT NULL,
  local_ref text NOT NULL,
  parent_local_ref text,
  suggested_atom_type text NOT NULL,
  resolved_atom_type text,
  suggested_from_category text,
  content_no text,
  content_en text,
  structured_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key text,
  source_type text NOT NULL,
  source_ref text,
  source_quote text,
  parse_confidence numeric(3,2),
  status text NOT NULL DEFAULT 'ubehandlet'::text,
  promoted_atom_id uuid,
  question_ref text,
  rejected_reason text,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
-- constraint cv_parse_candidates_local_ref_unique: UNIQUE (import_id, local_ref)
-- constraint cv_parse_candidates_pkey: PRIMARY KEY (id)
ALTER TABLE public.cv_parse_candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY cv_parse_candidates_delete_own ON public.cv_parse_candidates AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY cv_parse_candidates_insert_own ON public.cv_parse_candidates AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY cv_parse_candidates_select_own ON public.cv_parse_candidates AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY cv_parse_candidates_update_own ON public.cv_parse_candidates AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.documents (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  application_id uuid,
  title text NOT NULL,
  document_type document_type NOT NULL,
  content_text text,
  file_path text,
  file_name text,
  file_size_bytes bigint,
  is_base_version boolean DEFAULT false,
  tailored_for text,
  customization_notes text,
  version integer DEFAULT 1,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  company_name text,
  mime_type text,
  atom_ids uuid[],
  atom_snapshot jsonb,
  render_template_version text,
  ats_rules_version text,
  guard_version text,
  guard_result jsonb,
  quality_result jsonb,
  render_language text,
  documentation_category text,
  documentation_subcategory text,
  documentation_status text DEFAULT 'active'::text,
  visibility text DEFAULT 'private'::text,
  confidentiality_level text DEFAULT 'normal'::text,
  source_context text,
  extracted_text text,
  ai_summary text,
  ai_processed_at timestamp with time zone,
  embedding_status text DEFAULT 'not_started'::text,
  career_stage_relevance text[],
  role_relevance_tags text[],
  evidence_strength numeric DEFAULT 0,
  is_portfolio_featured boolean DEFAULT false,
  deleted_at timestamp with time zone,
  document_group_id uuid NOT NULL DEFAULT gen_random_uuid(),
  cv_variant text,
  opportunity_id uuid
);
-- constraint documents_pkey: PRIMARY KEY (id)
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can delete own documents" ON public.documents AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "Users can insert own documents" ON public.documents AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can update own documents" ON public.documents AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "Users can view own documents" ON public.documents AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.lead_dedupe_keys (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  dedupe_key text NOT NULL,
  source text NOT NULL,
  source_priority smallint NOT NULL DEFAULT 1,
  ref_table text,
  ref_id uuid,
  status text NOT NULL DEFAULT 'active'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
-- constraint lead_dedupe_keys_pkey: PRIMARY KEY (id)
ALTER TABLE public.lead_dedupe_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users own dedupe keys" ON public.lead_dedupe_keys AS PERMISSIVE FOR ALL TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));

CREATE TABLE IF NOT EXISTS public.result_access_signups (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  version_id uuid,
  name text,
  email text NOT NULL,
  access_token text,
  access_granted_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
-- constraint result_access_signups_access_token_key: UNIQUE (access_token)
-- constraint result_access_signups_pkey: PRIMARY KEY (id)
ALTER TABLE public.result_access_signups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin can read signups" ON public.result_access_signups AS PERMISSIVE FOR SELECT TO public USING (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Admin can update signups" ON public.result_access_signups AS PERMISSIVE FOR UPDATE TO public USING (has_role(auth.uid(), 'admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "Anyone can insert access signup" ON public.result_access_signups AS PERMISSIVE FOR INSERT TO public WITH CHECK (((email IS NOT NULL) AND (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'::text) AND (length(email) <= 254) AND (access_token IS NULL) AND (access_granted_at IS NULL)));

-- ===== Tabellrettigheter (fra relacl i produksjon) =====
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_batches TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_batches TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_batches TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_proposals TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_proposals TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.atom_enrichment_proposals TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_blocks TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_blocks TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_blocks TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_claims TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_claims TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_document_claims TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_imports TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_imports TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_imports TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_parse_candidates TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_parse_candidates TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_parse_candidates TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.documents TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.documents TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.documents TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.lead_dedupe_keys TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.lead_dedupe_keys TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.lead_dedupe_keys TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.result_access_signups TO anon;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.result_access_signups TO authenticated;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.result_access_signups TO service_role;
GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cv_generation_jobs TO service_role;
GRANT DELETE, INSERT, SELECT, UPDATE ON public.cv_generation_jobs TO authenticated;
-- cv_generation_jobs: ingen rettigheter til anon

-- ===== Funksjoner (pg_get_functiondef, ordrett) =====
CREATE OR REPLACE FUNCTION public.cv_review_basis_reconcile(p_import_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid;
  v_updates int := 0;
  v_blocked jsonb := '[]'::jsonb;
begin
  select user_id into v_user from public.cv_imports where id = p_import_id;
  if v_user is null then
    raise exception 'Ukjent import';
  end if;
  if coalesce(auth.role(), 'service_role') <> 'service_role' and auth.uid() is distinct from v_user then
    raise exception 'Ingen tilgang til denne importen';
  end if;

  with p as (
    select pr.proposal_payload->'structured_data' d
    from public.atom_enrichment_proposals pr
    join public.atom_enrichment_batches b on b.id = pr.batch_id
    where b.source_id = p_import_id::text
      and pr.proposal_payload->>'atom_type' = 'role'
  ), upd as (
    update public.cv_parse_candidates c
    set suggested_atom_type = 'role',
        parent_local_ref = null,
        structured_data = coalesce(c.structured_data,'{}'::jsonb) || jsonb_build_object(
          'original_suggested_atom_type', coalesce(c.structured_data->'original_suggested_atom_type', to_jsonb(c.suggested_atom_type)),
          'v2_role_local_id', p.d->>'local_id',
          'v2_reconciled', true,
          'title', case when coalesce((p.d->>'provisional')::boolean,false) then 'null'::jsonb else coalesce(p.d->'title','null'::jsonb) end,
          'employer', coalesce(p.d->'employer','null'::jsonb),
          'start_date', coalesce(p.d->'start_date','null'::jsonb),
          'end_date', coalesce(p.d->'end_date','null'::jsonb),
          'date_precision', coalesce(p.d->'date_precision','null'::jsonb),
          'appointment_relation', coalesce(p.d->'appointment_relation','null'::jsonb),
          'concurrent_with_role_local_ids', coalesce(p.d->'concurrent_with_role_local_ids','[]'::jsonb),
          'provisional', coalesce((p.d->>'provisional')::boolean,false),
          'needs_role_title', (coalesce((p.d->>'provisional')::boolean,false) or nullif(p.d->>'title','') is null),
          'needs_review_reason', coalesce(p.d->'needs_review_reason','null'::jsonb)
        ),
        updated_at = now()
    from p
    where c.import_id = p_import_id
      and c.local_ref = p.d->>'parse_local_ref'
      and c.status = 'ubehandlet'
      and c.promoted_atom_id is null
      and coalesce(c.suggested_atom_type,'') <> 'role'
    returning 1
  )
  select count(*) into v_updates from upd;

  with r as (
    select pr.proposal_payload->'structured_data'->>'local_id' as role_local_id,
           pr.proposal_payload->'structured_data'->>'parse_local_ref' as role_ref
    from public.atom_enrichment_proposals pr
    join public.atom_enrichment_batches b on b.id = pr.batch_id
    where b.source_id = p_import_id::text
      and pr.proposal_payload->>'atom_type' = 'role'
  ), a as (
    select pr.proposal_payload->'structured_data'->>'parse_local_ref' as ref,
           pr.proposal_payload->'structured_data'->>'role_local_id' as role_local_id,
           pr.proposal_payload->'structured_data'->>'content_kind' as content_kind
    from public.atom_enrichment_proposals pr
    join public.atom_enrichment_batches b on b.id = pr.batch_id
    where b.source_id = p_import_id::text
      and pr.proposal_payload->>'atom_type' in ('achievement','role_evidence')
  ), upd2 as (
    update public.cv_parse_candidates c
    set parent_local_ref = r.role_ref,
        structured_data = coalesce(c.structured_data,'{}'::jsonb) || jsonb_build_object(
          'v2_reconciled', true,
          'v2_role_local_id', a.role_local_id,
          'content_kind', coalesce(a.content_kind, 'result')
        ),
        updated_at = now()
    from a
    join r on r.role_local_id = a.role_local_id
    where c.import_id = p_import_id
      and c.local_ref = a.ref
      and c.status = 'ubehandlet'
      and c.promoted_atom_id is null
      and coalesce(c.suggested_atom_type,'') <> 'role'
      and coalesce(c.parent_local_ref,'') is distinct from r.role_ref
    returning 1
  )
  select v_updates + count(*) into v_updates from upd2;

  select coalesce(jsonb_agg(jsonb_build_object(
           'local_ref', c.local_ref,
           'status', c.status,
           'promoted_atom_id', c.promoted_atom_id,
           'current_title', c.structured_data->>'title')), '[]'::jsonb)
    into v_blocked
  from public.cv_parse_candidates c
  where c.import_id = p_import_id
    and (c.status <> 'ubehandlet' or c.promoted_atom_id is not null)
    and exists (
      select 1
      from public.atom_enrichment_proposals pr
      join public.atom_enrichment_batches b on b.id = pr.batch_id
      where b.source_id = p_import_id::text
        and pr.proposal_payload->>'atom_type' = 'role'
        and pr.proposal_payload->'structured_data'->>'parse_local_ref' = c.local_ref
        and (
          coalesce((pr.proposal_payload->'structured_data'->>'provisional')::boolean,false)
          or nullif(pr.proposal_payload->'structured_data'->>'title','') is null
          or nullif(pr.proposal_payload->'structured_data'->>'title','') is distinct from nullif(c.structured_data->>'title','')
        )
    );

  return jsonb_build_object('updates', v_updates, 'blocked', v_blocked);
end;
$function$
;

-- ACL: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}

CREATE OR REPLACE FUNCTION public.internal_ai_get_cv_generation(p_user_id uuid, p_job_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v jsonb; v_job public.cv_generation_jobs%ROWTYPE; v_doc public.documents%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), 'service_role') <> 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'not_found');
  END IF;
  SELECT * INTO v_job FROM public.cv_generation_jobs
   WHERE id = p_job_id AND user_id = p_user_id;
  IF v_job.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error_code', 'not_found');
  END IF;

  SELECT * INTO v_doc FROM public.documents WHERE id = v_job.document_id;

  v := jsonb_build_object(
    'jobId', v_job.id,
    'status', v_job.status,
    'step', v_job.current_step,
    'attemptCount', v_job.attempt_count,
    'maxAttempts', v_job.max_attempts,
    'updatedAt', v_job.updated_at,
    'errorCode', v_job.error_code,
    'documentGroupId', v_job.document_group_id,
    'documentVersionId', v_job.document_id,
    'readiness', v_job.input_payload->'readiness',
    'document', CASE WHEN v_doc.id IS NULL THEN NULL ELSE jsonb_build_object(
        'documentVersionId', v_doc.id,
        'version', v_doc.version,
        'title', v_doc.title,
        'language', v_doc.render_language,
        'outputHash', v_job.step_state->>'output_hash',
        'snapshotHash', v_job.input_payload->>'snapshot_hash',
        'contentText', v_doc.content_text,
        'quality', v_doc.quality_result,
        'guard', v_doc.guard_result,
        'ats', v_job.step_state->'ats',
        'blocks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'blockId', b.block_id, 'section', b.section, 'text', b.text,
            'supportingAtomIds', to_jsonb(b.supporting_atom_ids),
            'requirementAtomIds', to_jsonb(b.requirement_atom_ids),
            'claimIds', to_jsonb(b.claim_ids),
            'sourceSnapshotHash', b.source_snapshot_hash) ORDER BY b.ordinal)
          FROM public.cv_document_blocks b WHERE b.document_id = v_doc.id), '[]'::jsonb),
        'claims', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'claimId', c.claim_id, 'blockId', c.block_id, 'type', c.claim_type,
            'value', c.value, 'supportingAtomIds', to_jsonb(c.supporting_atom_ids),
            'verification', c.verification))
          FROM public.cv_document_claims c WHERE c.document_id = v_doc.id), '[]'::jsonb)
      ) END
  );
  RETURN jsonb_build_object('ok', true, 'generation', v);
END $function$
;

-- ACL: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}

CREATE OR REPLACE FUNCTION public.register_lead(p_user_id uuid, p_source text, p_priority smallint, p_dedupe_key text, p_ref_table text, p_ref_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE existing public.lead_dedupe_keys%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), 'service_role') <> 'service_role' AND auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Ingen tilgang' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing FROM public.lead_dedupe_keys WHERE user_id = p_user_id AND dedupe_key = p_dedupe_key LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.lead_dedupe_keys(user_id, dedupe_key, source, source_priority, ref_table, ref_id, status)
    VALUES (p_user_id, p_dedupe_key, p_source, p_priority, p_ref_table, p_ref_id, 'active');
    RETURN true;
  END IF;
  IF existing.status IN ('dismissed','deleted','promoted') THEN RETURN false; END IF;
  IF p_priority > existing.source_priority THEN
    UPDATE public.lead_dedupe_keys SET source = p_source, source_priority = p_priority,
           ref_table = p_ref_table, ref_id = p_ref_id, updated_at = now()
     WHERE id = existing.id;
    RETURN true;
  END IF;
  RETURN false;
END; $function$
;

-- ACL: {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}

-- ===== Kjørerettigheter (fra proacl i produksjon) =====
REVOKE ALL ON FUNCTION public.register_lead(uuid, text, smallint, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_lead(uuid, text, smallint, text, text, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.internal_ai_get_cv_generation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.internal_ai_get_cv_generation(uuid, uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.cv_review_basis_reconcile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cv_review_basis_reconcile(uuid) TO authenticated, service_role;
