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
--> statement-breakpoint
-- A separate observer login must exist before rollout. Never grant it table access.
CREATE SCHEMA km_ops;
--> statement-breakpoint
REVOKE ALL ON SCHEMA km_ops FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION km_ops.career_status()
RETURNS TABLE(visible boolean, definitions int, legacy int, expected int, overlaps int,
              busy boolean, paused boolean, recent boolean, observed_ms text)
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
SET row_security = off
AS $status$
SELECT (current_setting('row_security') = 'off' AND EXISTS (SELECT 1 FROM public.career_material_worker_state WHERE id=1)) AS visible,
 count(*) FILTER (WHERE lower(command) LIKE '%career-material%')::int AS definitions,
 count(*) FILTER (WHERE lower(command) LIKE '%career-material%' AND active)::int AS legacy,
 count(*) FILTER (WHERE lower(command) LIKE '%career-material%' AND schedule='*/5 * * * *')::int AS expected,
 count(*) FILTER (WHERE active AND lower(command) ~ 'application-package|job-email')::int AS overlaps,
 EXISTS (SELECT FROM public.career_material_worker_state
   WHERE lease_owner IS NOT NULL AND (lease_expires_at IS NULL OR lease_expires_at > now())) AS busy,
 EXISTS (SELECT FROM public.career_material_worker_state WHERE paused_reason IS NOT NULL) AS paused,
 EXISTS (SELECT FROM public.career_material_worker_state WHERE last_run_at > now()-interval '5 minutes') AS recent,
 floor(extract(epoch from clock_timestamp())*1000)::bigint::text AS observed_ms
FROM cron.job;
$status$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION km_ops.career_status() FROM PUBLIC, anon, authenticated, service_role;
--> statement-breakpoint
GRANT USAGE ON SCHEMA km_ops TO km_career_observer;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION km_ops.career_status() TO km_career_observer;
--> statement-breakpoint
DO $guard$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'km_career_observer'
    AND (NOT rolcanlogin OR EXISTS (SELECT FROM pg_auth_members WHERE member=pg_roles.oid)
    OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
    OR has_any_column_privilege(oid,'cron.job','INSERT,UPDATE,REFERENCES')
    -- Hosted pg_cron grants PUBLIC SELECT behind schema isolation and owner RLS.
    -- Reject direct grants even when PUBLIC supplies the same privilege.
    OR has_schema_privilege(oid,'cron','USAGE,CREATE')
    OR EXISTS (SELECT FROM pg_class c, LATERAL aclexplode(c.relacl) a
               WHERE c.oid='cron.job'::regclass AND a.grantee=pg_roles.oid)
    OR EXISTS (SELECT FROM pg_attribute col, LATERAL aclexplode(col.attacl) a
               WHERE col.attrelid='cron.job'::regclass AND a.grantee=pg_roles.oid)
    OR (has_any_column_privilege(oid,'cron.job','SELECT') AND NOT (
      (SELECT relrowsecurity FROM pg_class WHERE oid='cron.job'::regclass)
      AND EXISTS (SELECT FROM pg_class c, LATERAL aclexplode(c.relacl) a
                  WHERE c.oid='cron.job'::regclass AND a.grantee=0 AND a.privilege_type='SELECT')
      AND (SELECT count(*)=1 AND bool_and(pg_get_expr(polqual,polrelid)
             IS NOT DISTINCT FROM '(username = CURRENT_USER)')
           FROM pg_policy WHERE polrelid='cron.job'::regclass AND polcmd IN ('*','r'))
      AND NOT EXISTS (SELECT FROM cron.job WHERE username='km_career_observer')
    ))
    OR has_any_column_privilege(oid,'public.career_material_worker_state','SELECT,INSERT,UPDATE,REFERENCES')
    OR has_table_privilege(oid,'cron.job','DELETE,TRUNCATE,TRIGGER')
    OR has_table_privilege(oid,'public.career_material_worker_state','DELETE,TRUNCATE,TRIGGER'))) THEN
    RAISE EXCEPTION 'observer requires a dedicated restricted role';
  END IF;
  IF EXISTS (SELECT FROM pg_proc p, LATERAL aclexplode(p.proacl) a
      WHERE p.oid = 'km_ops.career_status()'::regprocedure
      AND (a.grantee NOT IN (p.proowner,'km_career_observer'::regrole)
        OR (a.grantee <> p.proowner AND a.is_grantable))) THEN
    RAISE EXCEPTION 'unexpected status function grant';
  END IF;
  IF NOT (SELECT visible FROM km_ops.career_status()) THEN
    RAISE EXCEPTION 'missing worker state';
  END IF;
END
$guard$;
