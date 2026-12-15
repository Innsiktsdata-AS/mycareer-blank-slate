-- KM-02A. Keep owner reads and trusted service ingestion. No row changes.
SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
DO $km$
DECLARE
  target regclass;
  pol record;
  client text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'public.email_job_sources'::regclass, 'public.imported_job_emails'::regclass,
    'public.inbound_email_deliveries'::regclass, 'public.inbound_email_delivery_attempts'::regclass
  ] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target);
    FOR pol IN SELECT polname FROM pg_policy WHERE polrelid = target LOOP
      EXECUTE format('DROP POLICY %I ON %s', pol.polname, target);
    END LOOP;
    EXECUTE format('CREATE POLICY km_owner_read ON %s FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()))', target);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated, service_role', target);
    IF to_regrole('sandbox_exec') IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON %s FROM sandbox_exec', target);
    END IF;
    EXECUTE format('GRANT SELECT ON %s TO authenticated', target);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO service_role', target);
    FOR client IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec') LOOP
      IF has_table_privilege(client,target,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(client,target,'INSERT,UPDATE,REFERENCES')
        OR (client <> 'authenticated' AND has_any_column_privilege(client,target,'SELECT'))
        OR (current_setting('server_version_num')::int >= 170000 AND has_table_privilege(client,target,'MAINTAIN'))
        OR pg_has_role(client,'service_role','MEMBER')
        OR (client = 'authenticated' AND (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = client))
      THEN RAISE EXCEPTION 'unexpected effective privileges on % for %', target, client;
      END IF;
    END LOOP;
  END LOOP;
END
$km$;
--> statement-breakpoint
-- Legacy parent DELETE cascades to sources and deliveries and mutates imports.
REVOKE DELETE, TRUNCATE ON public.email_connections FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DO $parent$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated','sandbox_exec')
    AND has_table_privilege(oid, 'public.email_connections','DELETE,TRUNCATE'))
  THEN RAISE EXCEPTION 'legacy parent cascade still reachable'; END IF;
END
$parent$;
--> statement-breakpoint
-- PostgreSQL 15+. Retention removes the pointer, never the mandatory owner.
ALTER TABLE public.job_leads
 DROP CONSTRAINT job_leads_imported_job_email_fk,
 ADD CONSTRAINT job_leads_imported_job_email_fk FOREIGN KEY(user_id, imported_job_email_id)
 REFERENCES public.imported_job_emails(user_id,id) ON DELETE SET NULL (imported_job_email_id);
--> statement-breakpoint
ALTER TABLE public.inbound_email_deliveries
 DROP CONSTRAINT inbound_email_deliveries_email_fkey,
 ADD CONSTRAINT inbound_email_deliveries_email_fkey FOREIGN KEY(user_id, imported_job_email_id)
 REFERENCES public.imported_job_emails(user_id,id) ON DELETE SET NULL (imported_job_email_id);
--> statement-breakpoint
-- Validate existing ownership. Stop on orphans, never purge them to make validation pass.
ALTER TABLE public.job_leads ADD CONSTRAINT km_lead_owner
 FOREIGN KEY(user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE public.email_connections ADD CONSTRAINT km_connection_owner
 FOREIGN KEY(user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
--> statement-breakpoint
-- Durable record committed in the same transaction as the Drizzle ledger.
CREATE TABLE drizzle.km_release_receipts (
 tag text PRIMARY KEY, revision text NOT NULL, sql_hash text NOT NULL, schema_hash text NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
--> statement-breakpoint
REVOKE ALL ON drizzle.km_release_receipts FROM PUBLIC, anon, authenticated, service_role;
