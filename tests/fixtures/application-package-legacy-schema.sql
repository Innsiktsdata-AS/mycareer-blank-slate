-- Test-only schema subset from read-only catalog metadata, 23 Nov 2026.
-- Generated columns and check constraints retained. No production rows.
-- Foreign relationships outside this subset intentionally not cloned.
CREATE SCHEMA IF NOT EXISTS ai;
CREATE TYPE public.application_status AS ENUM ('wishlist','applied','interviewing','offer','rejected','withdrawn','accepted','identifisert','søknad_generert','søknad_sendt','screening','intervju_1','intervju_2','intervju_3','intervju_4','case_study','candidate_profiling','tilbud_mottatt','avsluttet','trukket');
CREATE TYPE public.atom_enrichment_proposal_action AS ENUM ('create_atom','update_atom','merge_atoms','deactivate_atom','flag_conflict','suggest_positioning','suggest_narrative','suggest_evidence','suggest_preference_clarification');
CREATE TYPE public.atom_enrichment_proposal_status AS ENUM ('pending_review','approved','rejected','merged','needs_more_context','superseded','expired');
CREATE TYPE public.document_type AS ENUM ('cv','søknadsbrev','case_dokument','referanseliste','annet');
CREATE TYPE public.priority_level AS ENUM ('høy','middels','lav');
CREATE TABLE public.applications (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, company_name text NOT NULL, role_title text, status application_status DEFAULT 'identifisert'::application_status NOT NULL, priority priority_level DEFAULT 'middels'::priority_level, job_url text, location text, work_type text, source text, notes text, applied_date date, industry text, company_size text, company_website text, company_linkedin text, recruiter_name text, recruiter_email text, contact_name text, contact_email text, contact_linkedin text, salary_currency text, salary_range_min numeric, salary_range_max numeric, available_from date, internal_assessment text, is_starred boolean DEFAULT false, rating numeric, role_type text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, contact_phone text, recruiter_phone text, company_id uuid, ai_score smallint, ai_reasoning text, ai_match_highlights text, ai_concerns text, salary_text text, posted_text text, raw_snippet text, source_subject text, source_email_from text, cv_used_path text, cv_used_language text, letter_generated_at timestamp with time zone, letter_sent_at timestamp with time zone, next_followup_at date, followup_notes text, reminder_sent_at timestamp with time zone, application_due timestamp with time zone);
CREATE TABLE public.atom_enrichment_proposals (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, batch_id uuid NOT NULL, proposal_action atom_enrichment_proposal_action NOT NULL, target_atom_type text NOT NULL, target_atom_id uuid, target_entity_type text, target_entity_id uuid, source_type text NOT NULL, source_id text, source_hash text, source_table text, source_record_id uuid, proposal_payload jsonb DEFAULT '{}'::jsonb NOT NULL, existing_atom_snapshot jsonb, diff jsonb, rationale text, explanation text, confidence numeric, inferred boolean DEFAULT true NOT NULL, status atom_enrichment_proposal_status DEFAULT 'pending_review'::atom_enrichment_proposal_status NOT NULL, reviewed_at timestamp with time zone, reviewed_by uuid, reviewer_comment text, superseded_by_proposal_id uuid, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, source_import_id uuid, normalizer_version text, prompt_version text, model_run_id uuid, applied_atom_id uuid);
CREATE TABLE public.career_atom_links (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, from_atom_id uuid NOT NULL, to_atom_id uuid NOT NULL, link_type text NOT NULL, decided_by text DEFAULT 'machine_suggested'::text NOT NULL, status text DEFAULT 'foreslatt'::text NOT NULL, confidence text, reasons jsonb DEFAULT '{}'::jsonb NOT NULL, review_import_id uuid NOT NULL, source_candidate_id uuid, supersedes_link_id uuid, superseded_at timestamp with time zone, superseded_reason text, created_at timestamp with time zone DEFAULT now() NOT NULL, decided_at timestamp with time zone, decided_by_user_id uuid);
CREATE TABLE public.career_atom_parent_projection (atom_id uuid NOT NULL, user_id uuid NOT NULL, parent_atom_id uuid NOT NULL, link_id uuid NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.career_atom_sources (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, atom_id uuid NOT NULL, document_id uuid, origin text NOT NULL, proposal_id uuid, source_quote text, approved_at timestamp with time zone DEFAULT now() NOT NULL, approved_by uuid, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.career_atoms (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, atom_kind text NOT NULL, atom_type text, atom_class text GENERATED ALWAYS AS (
CASE atom_type
    WHEN 'skill'::text THEN 'kompetanse'::text
    WHEN 'education'::text THEN 'kvalifikasjon'::text
    WHEN 'certification'::text THEN 'kvalifikasjon'::text
    WHEN 'language'::text THEN 'kvalifikasjon'::text
    WHEN 'domain'::text THEN 'eksponering'::text
    WHEN 'tool'::text THEN 'instrument'::text
    WHEN 'achievement'::text THEN 'resultat'::text
    WHEN 'metric'::text THEN 'resultat'::text
    WHEN 'project'::text THEN 'resultat'::text
    WHEN 'volunteer'::text THEN 'resultat'::text
    ELSE NULL::text
END) STORED, parent_atom_id uuid, content_no text, content_en text, structured_data jsonb DEFAULT '{}'::jsonb NOT NULL, source_type text NOT NULL, source_ref text, source_quote text, evidence_atom_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL, confidence text DEFAULT 'imported'::text NOT NULL, attestation text, viktighet smallint, user_confirmed boolean DEFAULT false NOT NULL, user_locked boolean DEFAULT false NOT NULL, is_active boolean DEFAULT true NOT NULL, refreshed_at timestamp with time zone, stale_at timestamp with time zone, last_seen_at timestamp with time zone DEFAULT now(), created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, due_at timestamp with time zone, state text, mangel_state text, valid_from date, valid_to date, target_position_id uuid, target_requirement_id uuid, event_start date, event_end date, event_precision text);
CREATE TABLE public.documents (id uuid DEFAULT gen_random_uuid() NOT NULL, user_id uuid NOT NULL, application_id uuid, title text NOT NULL, document_type document_type NOT NULL, content_text text, file_path text, file_name text, file_size_bytes bigint, is_base_version boolean DEFAULT false, tailored_for text, customization_notes text, version integer DEFAULT 1, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, company_name text, mime_type text, atom_ids uuid[], atom_snapshot jsonb, render_template_version text, ats_rules_version text, guard_version text, guard_result jsonb, quality_result jsonb, render_language text, documentation_category text, documentation_subcategory text, documentation_status text DEFAULT 'active'::text, visibility text DEFAULT 'private'::text, confidentiality_level text DEFAULT 'normal'::text, source_context text, extracted_text text, ai_summary text, ai_processed_at timestamp with time zone, embedding_status text DEFAULT 'not_started'::text, career_stage_relevance text[], role_relevance_tags text[], evidence_strength numeric DEFAULT 0, is_portfolio_featured boolean DEFAULT false, deleted_at timestamp with time zone, document_group_id uuid DEFAULT gen_random_uuid() NOT NULL, cv_variant text, opportunity_id uuid);
CREATE TABLE public.job_ads (id uuid DEFAULT gen_random_uuid() NOT NULL, application_id uuid NOT NULL, raw_text text, source_url text, application_deadline date, must_have_keywords text[], nice_to_have text[], key_requirements text[], parsed_company text, parsed_role text, parsed_location text, parsed_work_type text, fit_analysis text, salary_info text, imported_at timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, about_role text, about_company text, ideal_candidate text);
CREATE TABLE public.profiles (id uuid NOT NULL, display_name text, email text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, headline text, bio text, years_experience integer, current_role_title text, current_employer text, industries text[], skills text[], languages text[], target_roles text[], target_industries text[], target_seniority text, work_types text[], target_country text, target_region text, target_city text, willing_to_relocate boolean, salary_expectation_min integer, salary_expectation_max integer, salary_currency text DEFAULT 'NOK'::text, available_from date, motivation text, strengths text, weaknesses text, achievements text, deal_breakers text, additional_notes text, cv_no_word_path text, cv_no_pdf_path text, cv_no_updated_at timestamp with time zone, cv_en_word_path text, cv_en_pdf_path text, cv_en_updated_at timestamp with time zone, linkedin_id text, linkedin_headline text, linkedin_vanity_url text, linkedin_picture_url text, linkedin_connected_at timestamp with time zone, onboarding_completed boolean DEFAULT false, onboarding_step integer, onboarding_started_at timestamp with time zone, onboarding_completed_at timestamp with time zone, full_name text, phone text, target_role text, preferred_locations text[] DEFAULT '{}'::text[], job_search_keywords text, listings_last_fetched_at timestamp with time zone, given_name text, linkedin_email_verified boolean, linkedin_locale text, preferred_work_extents text[] DEFAULT '{}'::text[] NOT NULL, preferred_engagement_types text[] DEFAULT '{}'::text[] NOT NULL);
CREATE TABLE ai.model_pricing (id uuid DEFAULT gen_random_uuid() NOT NULL, model_id text NOT NULL, currency text DEFAULT 'USD'::text NOT NULL, input_per_mtok numeric(12,6) NOT NULL, output_per_mtok numeric(12,6) NOT NULL, cache_read_per_mtok numeric(12,6), cache_write_per_mtok numeric(12,6), valid_from timestamp with time zone DEFAULT now() NOT NULL, valid_to timestamp with time zone, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE ai.model_profiles (id uuid DEFAULT gen_random_uuid() NOT NULL, profile_key text NOT NULL, task_key text NOT NULL, model_id text NOT NULL, prompt_version text NOT NULL, max_tokens integer NOT NULL, request_options jsonb DEFAULT '{}'::jsonb NOT NULL, capabilities jsonb DEFAULT '{}'::jsonb NOT NULL, cost_tier text DEFAULT 'standard'::text NOT NULL, is_active boolean DEFAULT true NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE ai.model_runs (id uuid DEFAULT gen_random_uuid() NOT NULL, correlation_id uuid NOT NULL, user_id uuid, job_id uuid, profile_id uuid, profile_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL, task_key text NOT NULL, model_id text NOT NULL, api_version text, request_id text, status text DEFAULT 'queued'::text NOT NULL, outcome text, error_code text, http_status integer, retry_count integer DEFAULT 0 NOT NULL, input_tokens integer, output_tokens integer, cache_read_tokens integer, cache_write_tokens integer, cost_usd numeric(12,6), duration_ms integer, started_at timestamp with time zone DEFAULT now() NOT NULL, finished_at timestamp with time zone, estimated_cost_usd numeric, cost_complete boolean DEFAULT false NOT NULL, pricing_snapshot jsonb);
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_cache_read_check" CHECK (((cache_read_per_mtok IS NULL) OR (cache_read_per_mtok >= (0)::numeric)));
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_cache_write_check" CHECK (((cache_write_per_mtok IS NULL) OR (cache_write_per_mtok >= (0)::numeric)));
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_currency_check" CHECK ((currency ~ '^[A-Z]{3}$'::text));
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_input_check" CHECK ((input_per_mtok >= (0)::numeric));
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_output_check" CHECK ((output_per_mtok >= (0)::numeric));
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_pkey" PRIMARY KEY (id);
ALTER TABLE ai.model_pricing ADD CONSTRAINT "model_pricing_validity_check" CHECK (((valid_to IS NULL) OR (valid_to > valid_from)));
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_capabilities_obj" CHECK ((jsonb_typeof(capabilities) = 'object'::text));
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_cost_tier_check" CHECK ((cost_tier = ANY (ARRAY['cheap'::text, 'standard'::text, 'expensive'::text])));
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_max_tokens_check" CHECK (((max_tokens > 0) AND (max_tokens <= 200000)));
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_pkey" PRIMARY KEY (id);
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_profile_key_key" UNIQUE (profile_key);
ALTER TABLE ai.model_profiles ADD CONSTRAINT "model_profiles_request_options_obj" CHECK ((jsonb_typeof(request_options) = 'object'::text));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_cache_read_check" CHECK (((cache_read_tokens IS NULL) OR (cache_read_tokens >= 0)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_cache_write_check" CHECK (((cache_write_tokens IS NULL) OR (cache_write_tokens >= 0)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_cost_check" CHECK (((cost_usd IS NULL) OR (cost_usd >= (0)::numeric)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_duration_check" CHECK (((duration_ms IS NULL) OR (duration_ms >= 0)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_http_status_check" CHECK (((http_status IS NULL) OR ((http_status >= 100) AND (http_status <= 599))));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_input_tokens_check" CHECK (((input_tokens IS NULL) OR (input_tokens >= 0)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_outcome_check" CHECK (((outcome IS NULL) OR (outcome = ANY (ARRAY['ok'::text, 'provider_error'::text, 'timeout'::text, 'invalid_output'::text, 'cancelled'::text, 'configuration_error'::text]))));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_output_tokens_check" CHECK (((output_tokens IS NULL) OR (output_tokens >= 0)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_pkey" PRIMARY KEY (id);
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_retry_check" CHECK (((retry_count >= 0) AND (retry_count <= 10)));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_snapshot_obj" CHECK ((jsonb_typeof(profile_snapshot) = 'object'::text));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_status_check" CHECK ((status = ANY (ARRAY['queued'::text, 'running'::text, 'succeeded'::text, 'failed'::text, 'cancelled'::text, 'configuration_error'::text])));
ALTER TABLE ai.model_runs ADD CONSTRAINT "model_runs_terminal_finished" CHECK (((status = ANY (ARRAY['succeeded'::text, 'failed'::text, 'cancelled'::text, 'configuration_error'::text])) = (finished_at IS NOT NULL)));
ALTER TABLE public.applications ADD CONSTRAINT "applications_id_user_key" UNIQUE (id, user_id);
ALTER TABLE public.applications ADD CONSTRAINT "applications_pkey" PRIMARY KEY (id);
ALTER TABLE public.atom_enrichment_proposals ADD CONSTRAINT "atom_enrichment_proposals_pkey" PRIMARY KEY (id);
ALTER TABLE public.atom_enrichment_proposals ADD CONSTRAINT "atom_enrichment_proposals_target_atom_type_check" CHECK ((target_atom_type = ANY (ARRAY['career_atom'::text, 'user_preference_atom'::text, 'user_evidence_atom'::text, 'opportunity_requirement_atom'::text, 'company_profile_atom'::text, 'company_signal_atom'::text])));
ALTER TABLE public.career_atom_links ADD CONSTRAINT "career_atom_links_confidence_check" CHECK ((confidence = ANY (ARRAY['hoy'::text, 'lav'::text])));
ALTER TABLE public.career_atom_links ADD CONSTRAINT "career_atom_links_decided_by_check" CHECK ((decided_by = ANY (ARRAY['machine_suggested'::text, 'user_confirmed'::text, 'user_overridden'::text])));
ALTER TABLE public.career_atom_links ADD CONSTRAINT "career_atom_links_link_type_check" CHECK ((link_type = ANY (ARRAY['belegges_av'::text, 'oppnadd_i'::text, 'avledet_av'::text])));
ALTER TABLE public.career_atom_links ADD CONSTRAINT "career_atom_links_pkey" PRIMARY KEY (id);
ALTER TABLE public.career_atom_links ADD CONSTRAINT "career_atom_links_status_check" CHECK ((status = ANY (ARRAY['foreslatt'::text, 'aktiv'::text, 'avvist'::text, 'trenger_ny_vurdering'::text])));
ALTER TABLE public.career_atom_parent_projection ADD CONSTRAINT "career_atom_parent_projection_pkey" PRIMARY KEY (atom_id);
ALTER TABLE public.career_atom_sources ADD CONSTRAINT "career_atom_sources_atom_id_document_id_key" UNIQUE (atom_id, document_id);
ALTER TABLE public.career_atom_sources ADD CONSTRAINT "career_atom_sources_origin_check" CHECK ((origin = ANY (ARRAY['proposal'::text, 'credential_upload'::text])));
ALTER TABLE public.career_atom_sources ADD CONSTRAINT "career_atom_sources_pkey" PRIMARY KEY (id);
ALTER TABLE public.career_atom_sources ADD CONSTRAINT "career_atom_sources_source_quote_check" CHECK (((source_quote IS NULL) OR (length(source_quote) <= 600)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_atom_kind_check" CHECK ((atom_kind = ANY (ARRAY['evidens'::text, 'mangel'::text, 'onske'::text, 'maal'::text, 'begrensning'::text, 'verdi'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_atom_type_check" CHECK ((atom_type = ANY (ARRAY['role'::text, 'achievement'::text, 'metric'::text, 'context'::text, 'tool'::text, 'education'::text, 'skill'::text, 'domain'::text, 'language'::text, 'certification'::text, 'course'::text, 'project'::text, 'volunteer'::text, 'summary_fragment'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_attestation_check" CHECK ((attestation = ANY (ARRAY['selvrapportert'::text, 'dokumentert'::text, 'bekreftet_av_leder'::text, 'bekreftet_tredjepart'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_attestation_ck" CHECK (((attestation IS NULL) OR (atom_kind = 'evidens'::text)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_begrensning_ck" CHECK (((atom_kind <> 'begrensning'::text) OR (valid_from IS NOT NULL)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_confidence_check" CHECK ((confidence = ANY (ARRAY['imported'::text, 'inferred'::text, 'verified'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_event_needs_precision_chk" CHECK (((event_start IS NULL) = (event_precision IS NULL)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_event_order_chk" CHECK (((event_end IS NULL) OR (event_start IS NULL) OR (event_end >= event_start)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_event_precision_chk" CHECK (((event_precision IS NULL) OR (event_precision = ANY (ARRAY['day'::text, 'month'::text, 'year'::text]))));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_kompetanse_verified_ck" CHECK (((NOT ((atom_type = 'skill'::text) AND (confidence = 'verified'::text))) OR (COALESCE(array_length(evidence_atom_ids, 1), 0) >= 1)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_maal_state_ck" CHECK (((atom_kind <> 'maal'::text) OR (state IS NOT NULL)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_mangel_state_check" CHECK ((mangel_state = ANY (ARRAY['identifisert'::text, 'i_arbeid'::text, 'lukket'::text, 'forkastet'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_mangel_state_ck" CHECK (((atom_kind <> 'mangel'::text) OR (mangel_state IS NOT NULL)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_parent_ck" CHECK (((parent_atom_id IS NULL) OR (atom_kind = 'evidens'::text)));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_pkey" PRIMARY KEY (id);
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_state_check" CHECK ((state = ANY (ARRAY['planlagt'::text, 'i_arbeid'::text, 'oppnadd'::text, 'forkastet'::text])));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_type_kind_ck" CHECK ((((atom_kind = 'evidens'::text) AND (atom_type IS NOT NULL)) OR ((atom_kind <> 'evidens'::text) AND (atom_type IS NULL))));
ALTER TABLE public.career_atoms ADD CONSTRAINT "career_atoms_viktighet_ck" CHECK ((((viktighet IS NULL) AND (atom_kind <> ALL (ARRAY['onske'::text, 'verdi'::text, 'begrensning'::text]))) OR ((atom_kind = ANY (ARRAY['onske'::text, 'verdi'::text, 'begrensning'::text])) AND ((viktighet IS NULL) OR ((viktighet >= 1) AND (viktighet <= 6))))));
ALTER TABLE public.documents ADD CONSTRAINT "documents_confidentiality_level_check" CHECK ((confidentiality_level = ANY (ARRAY['normal'::text, 'sensitive'::text, 'confidential'::text])));
ALTER TABLE public.documents ADD CONSTRAINT "documents_cv_variant_check" CHECK (((cv_variant IS NULL) OR (cv_variant = ANY (ARRAY['generell'::text, 'tilpasset'::text]))));
ALTER TABLE public.documents ADD CONSTRAINT "documents_cv_variant_only_for_cv" CHECK (((cv_variant IS NULL) OR (document_type = 'cv'::document_type)));
ALTER TABLE public.documents ADD CONSTRAINT "documents_documentation_status_check" CHECK ((documentation_status = ANY (ARRAY['active'::text, 'archived'::text, 'deleted'::text])));
ALTER TABLE public.documents ADD CONSTRAINT "documents_embedding_status_check" CHECK ((embedding_status = ANY (ARRAY['not_started'::text, 'queued'::text, 'processing'::text, 'completed'::text, 'failed'::text])));
ALTER TABLE public.documents ADD CONSTRAINT "documents_pkey" PRIMARY KEY (id);
ALTER TABLE public.documents ADD CONSTRAINT "documents_render_language_check" CHECK (((render_language IS NULL) OR (render_language = ANY (ARRAY['no'::text, 'en'::text]))));
ALTER TABLE public.documents ADD CONSTRAINT "documents_visibility_check" CHECK ((visibility = ANY (ARRAY['private'::text, 'shared'::text, 'public'::text, 'restricted'::text])));
ALTER TABLE public.job_ads ADD CONSTRAINT "job_ads_pkey" PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_pkey" PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_preferred_engagement_types_chk" CHECK ((preferred_engagement_types <@ ARRAY['permanent'::text, 'temporary'::text, 'project'::text, 'interim'::text]));
ALTER TABLE public.profiles ADD CONSTRAINT "profiles_preferred_work_extents_chk" CHECK ((preferred_work_extents <@ ARRAY['full_time'::text, 'part_time'::text]));
CREATE OR REPLACE FUNCTION public.career_atom_project_parent(p_atom_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_link public.career_atom_links%ROWTYPE;
  v_owned public.career_atom_parent_projection%ROWTYPE;
BEGIN
  SELECT user_id INTO v_user FROM public.career_atoms WHERE id = p_atom_id;
  IF v_user IS NULL THEN RETURN; END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> v_user THEN
    RAISE EXCEPTION 'Ikke tilgang';
  END IF;

  SELECT l.* INTO v_link
  FROM public.career_atom_links l
  JOIN public.career_atoms t ON t.id = l.to_atom_id
  JOIN public.career_atoms f ON f.id = l.from_atom_id
  WHERE l.from_atom_id = p_atom_id
    AND l.link_type = 'oppnadd_i'
    AND l.status = 'aktiv'
    AND l.superseded_at IS NULL
    AND t.is_active
    AND f.is_active
  LIMIT 1;

  SELECT * INTO v_owned FROM public.career_atom_parent_projection WHERE atom_id = p_atom_id;

  IF v_link.id IS NOT NULL THEN
    INSERT INTO public.career_atom_parent_projection (atom_id, user_id, parent_atom_id, link_id)
    VALUES (p_atom_id, v_user, v_link.to_atom_id, v_link.id)
    ON CONFLICT (atom_id) DO UPDATE
      SET parent_atom_id = EXCLUDED.parent_atom_id,
          link_id = EXCLUDED.link_id;

    UPDATE public.career_atoms
    SET parent_atom_id = v_link.to_atom_id, updated_at = now()
    WHERE id = p_atom_id
      AND (parent_atom_id IS NULL
           OR parent_atom_id IS DISTINCT FROM v_link.to_atom_id)
      AND (v_owned.atom_id IS NOT NULL OR parent_atom_id IS NULL);
  ELSE
    -- Nullstill kun en forelder projeksjonen selv eier.
    IF v_owned.atom_id IS NOT NULL THEN
      UPDATE public.career_atoms
      SET parent_atom_id = NULL, updated_at = now()
      WHERE id = p_atom_id AND parent_atom_id IS NOT DISTINCT FROM v_owned.parent_atom_id;
      DELETE FROM public.career_atom_parent_projection WHERE atom_id = p_atom_id;
    END IF;
  END IF;
END;
$function$;
CREATE OR REPLACE FUNCTION public.documents_default_own_group()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.document_group_id IS NULL
     OR NEW.document_group_id = NEW.id
     OR NOT EXISTS (
       SELECT 1 FROM public.documents g
       WHERE g.id = NEW.document_group_id AND g.user_id = NEW.user_id
     ) THEN
    NEW.document_group_id := NEW.id;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.internal_ai_get_active_profile(p_task_key text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
           'profile_id', p.id,
           'profile_key', p.profile_key,
           'task_key', p.task_key,
           'model_id', p.model_id,
           'prompt_version', p.prompt_version,
           'max_tokens', p.max_tokens,
           'request_options', p.request_options,
           'capabilities', p.capabilities,
           'cost_tier', p.cost_tier
         )
  FROM ai.model_profiles p
  WHERE p.task_key = p_task_key AND p.is_active
  ORDER BY p.updated_at DESC
  LIMIT 1;
$function$;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT ON public.profiles TO authenticated;
CREATE POLICY fixture_owner_read ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid())=id);
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.applications TO service_role;
GRANT SELECT ON public.applications TO authenticated;
CREATE POLICY fixture_owner_read ON public.applications FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.documents TO service_role;
GRANT SELECT ON public.documents TO authenticated;
CREATE POLICY fixture_owner_read ON public.documents FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.career_atoms ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.career_atoms TO service_role;
GRANT SELECT ON public.career_atoms TO authenticated;
CREATE POLICY fixture_owner_read ON public.career_atoms FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.career_atom_sources ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.career_atom_sources TO service_role;
GRANT SELECT ON public.career_atom_sources TO authenticated;
CREATE POLICY fixture_owner_read ON public.career_atom_sources FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.career_atom_links ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.career_atom_links TO service_role;
GRANT SELECT ON public.career_atom_links TO authenticated;
CREATE POLICY fixture_owner_read ON public.career_atom_links FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.career_atom_parent_projection ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.career_atom_parent_projection TO service_role;
GRANT SELECT ON public.career_atom_parent_projection TO authenticated;
CREATE POLICY fixture_owner_read ON public.career_atom_parent_projection FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.atom_enrichment_proposals ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.atom_enrichment_proposals TO service_role;
GRANT SELECT ON public.atom_enrichment_proposals TO authenticated;
CREATE POLICY fixture_owner_read ON public.atom_enrichment_proposals FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
GRANT ALL ON public.job_ads TO service_role;
-- job_ads owns data through application_id, not a nonexistent user_id column.
ALTER TABLE public.job_ads ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.job_ads TO authenticated;
CREATE POLICY fixture_job_ad_owner_read ON public.job_ads FOR SELECT TO authenticated
 USING (EXISTS (SELECT 1 FROM public.applications a WHERE a.id=job_ads.application_id AND a.user_id=(select auth.uid())));
GRANT USAGE ON SCHEMA ai TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA ai TO service_role;
CREATE TRIGGER documents_default_own_group BEFORE INSERT ON public.documents FOR EACH ROW EXECUTE FUNCTION public.documents_default_own_group();
REVOKE ALL ON FUNCTION public.career_atom_project_parent(uuid), public.documents_default_own_group(),public.internal_ai_get_active_profile(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.career_atom_project_parent(uuid),public.internal_ai_get_active_profile(text) TO service_role;

-- Existing document block/claim storage, from the same catalog snapshot.
CREATE TABLE public.cv_claim_attestations (id uuid DEFAULT gen_random_uuid() NOT NULL, document_id uuid NOT NULL, claim_id text NOT NULL, attested_by_user_id uuid NOT NULL, attested_at timestamp with time zone DEFAULT now() NOT NULL, attested_claim_text text NOT NULL, attested_claim_hash text NOT NULL, note text, external_source_name text, external_source_year integer, external_document_available boolean DEFAULT false NOT NULL, withdrawn_at timestamp with time zone, withdrawn_reason text, invalidated_at timestamp with time zone, invalidated_reason text, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, provenance jsonb DEFAULT '{}'::jsonb NOT NULL, attested_claim_version integer DEFAULT 1 NOT NULL, verification_at_attestation text, document_output_hash text);
CREATE TABLE public.cv_document_blocks (id uuid DEFAULT gen_random_uuid() NOT NULL, document_id uuid NOT NULL, user_id uuid NOT NULL, block_id text NOT NULL, section text NOT NULL, ordinal integer DEFAULT 0 NOT NULL, text text NOT NULL, supporting_atom_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL, requirement_atom_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL, claim_ids text[] DEFAULT '{}'::text[] NOT NULL, source_snapshot_hash text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
CREATE TABLE public.cv_document_claims (id uuid DEFAULT gen_random_uuid() NOT NULL, document_id uuid NOT NULL, user_id uuid NOT NULL, claim_id text NOT NULL, block_id text NOT NULL, claim_type text NOT NULL, value text NOT NULL, supporting_atom_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL, verification text DEFAULT 'unsupported'::text NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL);
ALTER TABLE public.cv_claim_attestations ADD CONSTRAINT "cv_claim_attestations_actor_check" CHECK ((attested_by_user_id IS NOT NULL));
ALTER TABLE public.cv_claim_attestations ADD CONSTRAINT "cv_claim_attestations_pkey" PRIMARY KEY (id);
ALTER TABLE public.cv_document_blocks ADD CONSTRAINT "cv_document_blocks_document_id_block_id_key" UNIQUE (document_id, block_id);
ALTER TABLE public.cv_document_blocks ADD CONSTRAINT "cv_document_blocks_pkey" PRIMARY KEY (id);
ALTER TABLE public.cv_document_claims ADD CONSTRAINT "cv_document_claims_claim_type_check" CHECK ((claim_type = ANY (ARRAY['hard'::text, 'soft'::text])));
ALTER TABLE public.cv_document_claims ADD CONSTRAINT "cv_document_claims_document_id_claim_id_key" UNIQUE (document_id, claim_id);
ALTER TABLE public.cv_document_claims ADD CONSTRAINT "cv_document_claims_pkey" PRIMARY KEY (id);
ALTER TABLE public.cv_document_claims ADD CONSTRAINT "cv_document_claims_verification_check" CHECK ((verification = ANY (ARRAY['supported'::text, 'partially_supported'::text, 'unsupported'::text, 'not_applicable'::text, 'user_attested'::text, 'contradicted'::text])));
ALTER TABLE public.cv_document_blocks ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.cv_document_blocks TO service_role;
GRANT SELECT ON public.cv_document_blocks TO authenticated;
CREATE POLICY fixture_owner_read ON public.cv_document_blocks FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.cv_document_claims ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.cv_document_claims TO service_role;
GRANT SELECT ON public.cv_document_claims TO authenticated;
CREATE POLICY fixture_owner_read ON public.cv_document_claims FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
ALTER TABLE public.cv_claim_attestations ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.cv_claim_attestations TO service_role;
GRANT SELECT ON public.cv_claim_attestations TO authenticated;
CREATE POLICY fixture_owner_read ON public.cv_claim_attestations FOR SELECT TO authenticated USING ((select auth.uid())=attested_by_user_id);
