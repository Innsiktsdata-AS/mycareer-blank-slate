-- Read only. Run against the independently verified target using a restricted connection.
SELECT jsonb_build_object(
  'observed_at', clock_timestamp(),
  'drizzle', (SELECT coalesce(jsonb_agg(jsonb_build_object('created_at',created_at,'hash',hash) ORDER BY created_at),'[]'::jsonb) FROM drizzle.__drizzle_migrations),
  'supabase_versions', (SELECT coalesce(jsonb_agg(version ORDER BY version),'[]'::jsonb) FROM supabase_migrations.schema_migrations)
) AS snapshot;
