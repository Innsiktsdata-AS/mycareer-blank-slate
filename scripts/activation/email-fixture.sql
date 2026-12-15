-- Disposable cluster only. Reduced schema from catalog metadata, no user records.
DO $$ BEGIN IF current_user <> 'km_test' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'isolated socket required'; END IF; END $$;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE ROLE sandbox_exec BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.sub',true)::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE TABLE email_connections(id uuid PRIMARY KEY, user_id uuid NOT NULL);
GRANT ALL ON email_connections TO authenticated,anon,service_role;
CREATE SCHEMA drizzle;
CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY);
CREATE TABLE email_job_sources (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email_connection_id uuid,
  source_system text NOT NULL,
  intake_mode text NOT NULL DEFAULT 'mailbox'::text,
  label text,
  filter_query text,
  sender_pattern text,
  inbound_alias_token text,
  is_active bool NOT NULL DEFAULT true,
  last_synced_internal_date text,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz
);
CREATE UNIQUE INDEX email_job_sources_one_forwarding_per_user_idx ON public.email_job_sources USING btree (user_id) WHERE (intake_mode = 'forwarding'::text);
CREATE UNIQUE INDEX email_job_sources_pkey ON public.email_job_sources USING btree (id);
CREATE UNIQUE INDEX email_job_sources_inbound_alias_token_key ON public.email_job_sources USING btree (inbound_alias_token);
CREATE UNIQUE INDEX email_job_sources_unique_mailbox_idx ON public.email_job_sources USING btree (user_id, email_connection_id, source_system) WHERE (email_connection_id IS NOT NULL);
CREATE UNIQUE INDEX email_job_sources_user_id_id_key ON public.email_job_sources USING btree (user_id, id);
CREATE UNIQUE INDEX email_job_sources_one_career_material_per_user_idx ON public.email_job_sources USING btree (user_id) WHERE (intake_mode = 'career_material'::text);
ALTER TABLE email_job_sources ADD CHECK ((source_system = ANY (ARRAY['finn'::text, 'linkedin'::text, 'other'::text])));
ALTER TABLE email_job_sources ADD CHECK (((intake_mode <> 'mailbox'::text) OR (email_connection_id IS NOT NULL)));
ALTER TABLE email_job_sources ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE email_job_sources ADD FOREIGN KEY (email_connection_id) REFERENCES email_connections(id) ON DELETE CASCADE;
ALTER TABLE email_job_sources ADD CHECK (((inbound_alias_token IS NULL) OR (inbound_alias_token ~ '^[a-z2-7]{26,64}$'::text)));
ALTER TABLE email_job_sources ADD CHECK ((intake_mode = ANY (ARRAY['mailbox'::text, 'forwarding'::text, 'career_material'::text])));
ALTER TABLE email_job_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY old ON email_job_sources FOR ALL TO authenticated USING (auth.uid()=user_id);
GRANT ALL ON email_job_sources TO anon,authenticated,service_role;
GRANT SELECT,INSERT ON email_job_sources TO sandbox_exec;
CREATE TABLE imported_job_emails (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email_connection_id uuid,
  email_job_source_id uuid,
  source_system text NOT NULL,
  intake_mode text NOT NULL DEFAULT 'mailbox'::text,
  provider_message_id text NOT NULL,
  provider_internal_date text,
  from_address text,
  to_address text,
  subject text,
  received_at timestamptz,
  raw_text text,
  raw_html text,
  size_bytes int4,
  parse_status text NOT NULL DEFAULT 'pending'::text,
  parse_confidence numeric,
  reject_reason text,
  parsed_at timestamptz,
  lead_count int4 NOT NULL DEFAULT 0,
  retain_until timestamptz NOT NULL DEFAULT (now() + '30 days'::interval),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX imported_job_emails_pkey ON public.imported_job_emails USING btree (id);
CREATE UNIQUE INDEX imported_job_emails_message_idx ON public.imported_job_emails USING btree (user_id, source_system, provider_message_id);
CREATE UNIQUE INDEX imported_job_emails_user_id_id_key ON public.imported_job_emails USING btree (user_id, id);
CREATE UNIQUE INDEX imported_job_emails_source_message_idx ON public.imported_job_emails USING btree (email_job_source_id, provider_message_id) WHERE ((email_job_source_id IS NOT NULL) AND (provider_message_id IS NOT NULL));
ALTER TABLE imported_job_emails ADD CHECK ((source_system = ANY (ARRAY['finn'::text, 'linkedin'::text, 'other'::text])));
ALTER TABLE imported_job_emails ADD CHECK ((intake_mode = ANY (ARRAY['mailbox'::text, 'forwarding'::text])));
ALTER TABLE imported_job_emails ADD CHECK ((parse_status = ANY (ARRAY['pending'::text, 'parsed'::text, 'partial'::text, 'rejected'::text, 'failed'::text])));
ALTER TABLE imported_job_emails ADD CHECK (((parse_confidence IS NULL) OR ((parse_confidence >= (0)::numeric) AND (parse_confidence <= (1)::numeric))));
ALTER TABLE imported_job_emails ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE imported_job_emails ADD FOREIGN KEY (email_connection_id) REFERENCES email_connections(id) ON DELETE SET NULL;
ALTER TABLE imported_job_emails ADD FOREIGN KEY (email_job_source_id) REFERENCES email_job_sources(id) ON DELETE SET NULL;
ALTER TABLE imported_job_emails ENABLE ROW LEVEL SECURITY;
CREATE POLICY old ON imported_job_emails FOR ALL TO authenticated USING (auth.uid()=user_id);
GRANT ALL ON imported_job_emails TO anon,authenticated,service_role;
GRANT SELECT,INSERT ON imported_job_emails TO sandbox_exec;
CREATE TABLE inbound_email_deliveries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  email_job_source_id uuid NOT NULL,
  provider text NOT NULL,
  provider_message_id text NOT NULL,
  alias_token text NOT NULL,
  from_domain text,
  size_bytes int4,
  outcome text NOT NULL,
  reject_reason text,
  imported_job_email_id uuid,
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  claim_token text,
  lease_expires_at timestamptz,
  attempt_count int4 NOT NULL DEFAULT 0,
  last_attempt_at timestamptz
);
CREATE UNIQUE INDEX inbound_email_deliveries_pkey ON public.inbound_email_deliveries USING btree (id);
CREATE UNIQUE INDEX inbound_email_deliveries_idempotency_idx ON public.inbound_email_deliveries USING btree (email_job_source_id, provider, provider_message_id);
ALTER TABLE inbound_email_deliveries ADD CHECK (((length(provider_message_id) >= 1) AND (length(provider_message_id) <= 512)));
ALTER TABLE inbound_email_deliveries ADD CHECK ((alias_token ~ '^[a-z2-7]{26,64}$'::text));
ALTER TABLE inbound_email_deliveries ADD CHECK (((size_bytes IS NULL) OR (size_bytes >= 0)));
ALTER TABLE inbound_email_deliveries ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE inbound_email_deliveries ADD FOREIGN KEY (user_id, email_job_source_id) REFERENCES email_job_sources(user_id, id) ON DELETE CASCADE;
ALTER TABLE inbound_email_deliveries ADD CONSTRAINT inbound_email_deliveries_email_fkey FOREIGN KEY (user_id, imported_job_email_id) REFERENCES imported_job_emails(user_id, id) ON DELETE SET NULL;
ALTER TABLE inbound_email_deliveries ADD CHECK ((outcome = ANY (ARRAY['processing'::text, 'accepted'::text, 'duplicate'::text, 'parse_failed'::text, 'ingest_failed'::text])));
ALTER TABLE inbound_email_deliveries ADD CHECK ((((outcome = 'processing'::text) AND (claim_token IS NOT NULL) AND (lease_expires_at IS NOT NULL)) OR (outcome <> 'processing'::text)));
ALTER TABLE inbound_email_deliveries ADD CHECK ((provider = ANY (ARRAY['lovable'::text, 'mailgun'::text, 'resend'::text])));
ALTER TABLE inbound_email_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY old ON inbound_email_deliveries FOR ALL TO authenticated USING (auth.uid()=user_id);
GRANT ALL ON inbound_email_deliveries TO anon,authenticated,service_role;
GRANT SELECT,INSERT ON inbound_email_deliveries TO sandbox_exec;
CREATE TABLE inbound_email_delivery_attempts (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL,
  user_id uuid NOT NULL,
  attempt_number int4 NOT NULL,
  outcome text NOT NULL,
  reject_reason text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX inbound_email_delivery_attempts_pkey ON public.inbound_email_delivery_attempts USING btree (id);
CREATE UNIQUE INDEX inbound_email_delivery_attempts_delivery_id_attempt_number_key ON public.inbound_email_delivery_attempts USING btree (delivery_id, attempt_number);
ALTER TABLE inbound_email_delivery_attempts ADD CHECK ((attempt_number >= 1));
ALTER TABLE inbound_email_delivery_attempts ADD CHECK ((outcome = ANY (ARRAY['processing'::text, 'accepted'::text, 'parse_failed'::text, 'ingest_failed'::text, 'lease_expired'::text])));
ALTER TABLE inbound_email_delivery_attempts ADD FOREIGN KEY (delivery_id) REFERENCES inbound_email_deliveries(id) ON DELETE CASCADE;
ALTER TABLE inbound_email_delivery_attempts ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE inbound_email_delivery_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY old ON inbound_email_delivery_attempts FOR ALL TO authenticated USING (auth.uid()=user_id);
GRANT ALL ON inbound_email_delivery_attempts TO anon,authenticated,service_role;
GRANT SELECT,INSERT ON inbound_email_delivery_attempts TO sandbox_exec;

-- Catalog projection of immediate FK consumers. Unrelated application fields omitted.
CREATE TABLE job_leads(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 email_connection_id uuid REFERENCES email_connections(id) ON DELETE SET NULL,
 imported_job_email_id uuid,
 CONSTRAINT job_leads_imported_job_email_fk FOREIGN KEY(user_id,imported_job_email_id)
 REFERENCES imported_job_emails(user_id,id) ON DELETE SET NULL
);
CREATE TABLE ai_integrations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 email_job_source_id uuid REFERENCES email_job_sources(id) ON DELETE SET NULL
);
CREATE TABLE documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 UNIQUE(id,user_id)
);
CREATE TABLE career_material_intakes(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, document_id uuid NOT NULL,
 inbound_delivery_id uuid UNIQUE REFERENCES inbound_email_deliveries(id) ON DELETE SET NULL,
 FOREIGN KEY(document_id,user_id) REFERENCES documents(id,user_id) ON DELETE CASCADE
);
CREATE TABLE career_material_attachments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 inbound_delivery_id uuid NOT NULL REFERENCES inbound_email_deliveries(id) ON DELETE CASCADE,
 document_id uuid REFERENCES documents(id) ON DELETE SET NULL,
 intake_id uuid REFERENCES career_material_intakes(id) ON DELETE SET NULL,
 parent_intake_id uuid REFERENCES career_material_intakes(id) ON DELETE SET NULL
);
CREATE TABLE documentation_packages(job_lead_id uuid REFERENCES job_leads(id) ON DELETE SET NULL);
CREATE TABLE job_match_evaluations(job_lead_id uuid REFERENCES job_leads(id) ON DELETE CASCADE);
