-- Return no commands or endpoints. Requires full pg_cron visibility.
SELECT current_user AS executor, NOT row_security_active('cron.job'::regclass) AS all_visible,
 count(*) FILTER (WHERE active AND lower(command) ~ 'career-material|application-package|job-email')::int AS conflicts,
 encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(jobid,active,schedule,
   username,database,command) ORDER BY jobid)::text,'[]'),'UTF8')),'hex') AS cron_hash
 FROM cron.job;
