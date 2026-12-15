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
