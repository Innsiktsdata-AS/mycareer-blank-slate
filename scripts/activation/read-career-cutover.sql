-- Read-only. A reviewer must also confirm external queues and HTTP requests have drained.
SELECT NOT row_security_active('cron.job'::regclass)
   AND NOT row_security_active('public.career_material_worker_state'::regclass) AS visible,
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
