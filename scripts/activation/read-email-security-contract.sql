-- KM-02A target contract, read-only; nonempty result blocks release.
-- No data or secrets are read. Effective table/column privileges include inherited grants.
WITH targets(name) AS (
 VALUES ('email_job_sources'),('imported_job_emails'),('inbound_email_deliveries'),('inbound_email_delivery_attempts')
), roles(name) AS (VALUES ('anon'),('authenticated'),('service_role')),
 privileges(name) AS (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')),
 checks AS (
 SELECT t.name AS table_name,r.name AS role_name,p.name AS privilege,
        c.oid IS NOT NULL AS table_exists,c.relrowsecurity AS rls,
        CASE WHEN c.oid IS NULL THEN false ELSE has_table_privilege(r.name,c.oid,p.name) END AS table_grant,
        CASE WHEN c.oid IS NOT NULL AND p.name IN ('SELECT','INSERT','UPDATE','REFERENCES')
          THEN has_any_column_privilege(r.name,c.oid,p.name) ELSE false END AS any_column_grant,
        (r.name='authenticated' AND p.name='SELECT') OR
        (r.name='service_role' AND p.name IN ('SELECT','INSERT','UPDATE','DELETE')) AS required,
        (r.name='service_role' AND p.name IN ('TRUNCATE','REFERENCES','TRIGGER')) AS not_checked
 FROM targets t CROSS JOIN roles r CROSS JOIN privileges p
 LEFT JOIN pg_namespace n ON n.nspname='public'
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=t.name AND c.relkind='r'
), violations AS (
 SELECT table_name,role_name,privilege,required,
        CASE WHEN required THEN table_grant ELSE table_grant OR any_column_grant END AS actual
 FROM checks WHERE table_exists AND NOT not_checked
 UNION ALL
 SELECT DISTINCT table_name,'all','RLS',true,coalesce(rls,false) FROM checks
)
SELECT table_name,role_name,privilege,required,actual
FROM violations WHERE actual IS DISTINCT FROM required
ORDER BY table_name,role_name,privilege;
