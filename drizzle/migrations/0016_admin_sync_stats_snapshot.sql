CREATE TABLE public.admin_sync_stats (
  source text PRIMARY KEY,
  stats jsonb NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  duration_ms integer
);
GRANT ALL ON public.admin_sync_stats TO service_role;
ALTER TABLE public.admin_sync_stats ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.admin_sync_stats IS 'Daglig øyeblikksbilde av tunge tellinger for adminsiden for synk. Kun service_role; ingen policyer med vilje.';

CREATE OR REPLACE FUNCTION public.admin_refresh_sync_stats()
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  t0 timestamptz;
  v jsonb;
BEGIN
  t0 := clock_timestamp();
  SELECT jsonb_build_object(
    'total', count(*),
    'active', count(*) FILTER (WHERE posting_status = 'active'),
    'inactive', count(*) FILTER (WHERE posting_status IN ('expired','removed')),
    'active_with_detail', count(*) FILTER (WHERE posting_status = 'active' AND (raw_payload->'nav_detail') IS NOT NULL),
    'active_missing_detail', count(*) FILTER (WHERE posting_status = 'active' AND (raw_payload->'nav_detail') IS NULL),
    'active_with_extent', count(*) FILTER (WHERE posting_status = 'active' AND work_extent IS NOT NULL),
    'active_with_engagement', count(*) FILTER (WHERE posting_status = 'active' AND engagement_type IS NOT NULL),
    'active_with_event_version', count(*) FILTER (WHERE posting_status = 'active' AND source_event_version IS NOT NULL),
    'rows_with_event_version', count(*) FILTER (WHERE source_event_version IS NOT NULL),
    'max_last_seen_at', max(last_seen_at),
    'max_source_event_version', max(source_event_version)
  ) INTO v
  FROM public.source_postings
  WHERE source = 'nav';

  INSERT INTO public.admin_sync_stats(source, stats, computed_at, duration_ms)
  VALUES ('nav', v, now(), (extract(epoch FROM clock_timestamp() - t0) * 1000)::integer)
  ON CONFLICT (source) DO UPDATE
    SET stats = EXCLUDED.stats, computed_at = EXCLUDED.computed_at, duration_ms = EXCLUDED.duration_ms;

  t0 := clock_timestamp();
  WITH cj AS MATERIALIZED (
    SELECT source_external_id, posting_status, (raw_payload IS NULL) AS no_payload, last_seen_at
    FROM public.source_postings
    WHERE source = 'careerjet'
      AND identity_role IS DISTINCT FROM 'superseded'
      AND identity_superseded_by_source_posting_id IS NULL
  )
  SELECT jsonb_build_object(
    'rows', count(*),
    'distinct_external_ids', count(source_external_id),
    'missing_raw_payload', count(*) FILTER (WHERE posting_status = 'active' AND no_payload),
    'min_last_seen', min(last_seen_at),
    'max_last_seen', max(last_seen_at),
    'median_last_seen', (percentile_cont(0.5) WITHIN GROUP (ORDER BY last_seen_at))::timestamptz,
    'prefix_counts', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('prefix', p.prefix, 'count', p.n) ORDER BY p.n DESC), '[]'::jsonb)
      FROM (
        SELECT CASE
            WHEN source_external_id LIKE 'cj_id_%' THEN 'cj_id_'
            WHEN source_external_id LIKE 'cj_url_%' THEN 'cj_url_'
            WHEN source_external_id LIKE 'cj_fp_%' THEN 'cj_fp_'
            WHEN source_external_id LIKE 'cj_thr_%' THEN 'cj_thr_'
            ELSE 'other' END AS prefix,
          count(*) AS n
        FROM cj GROUP BY 1
      ) p
    )
  ) INTO v
  FROM cj;

  INSERT INTO public.admin_sync_stats(source, stats, computed_at, duration_ms)
  VALUES ('careerjet', v, now(), (extract(epoch FROM clock_timestamp() - t0) * 1000)::integer)
  ON CONFLICT (source) DO UPDATE
    SET stats = EXCLUDED.stats, computed_at = EXCLUDED.computed_at, duration_ms = EXCLUDED.duration_ms;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_refresh_sync_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_refresh_sync_stats() TO service_role;

-- Lette, admin-sjekkede statusfunksjoner: sjekken (auth.uid() + has_role admin) ligger i
-- hver funksjon, så de må kunne kalles med den innloggede brukerens økt.
GRANT EXECUTE ON FUNCTION public.get_nav_sync_cron_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.nav_sync_vault_secret_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.nav_sync_target_cursor() TO authenticated;
GRANT EXECUTE ON FUNCTION public.nav_sync_repair_progress() TO authenticated;
GRANT EXECUTE ON FUNCTION public.nav_target_lease_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_nav_repair_cron_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_careerjet_sync_cron_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.careerjet_sync_vault_has_secret() TO authenticated;
GRANT EXECUTE ON FUNCTION public.careerjet_sync_term_coverage() TO authenticated;

COMMENT ON FUNCTION public.nav_sync_target_inventory() IS 'DEPRECATED: erstattet av admin_sync_stats (daglig øyeblikksbilde).';
COMMENT ON FUNCTION public.nav_sync_distinct_external_count() IS 'DEPRECATED: unik indeks på (source, source_external_id) gjør tellingen overflødig.';
COMMENT ON FUNCTION public.nav_sync_duplicate_external_ids() IS 'DEPRECATED: unik indeks på (source, source_external_id) gjør duplikater umulige.';
COMMENT ON FUNCTION public.nav_sync_count_missing_nav_detail() IS 'DEPRECATED: erstattet av admin_sync_stats.';
COMMENT ON FUNCTION public.careerjet_sync_distinct_external_count() IS 'DEPRECATED: erstattet av admin_sync_stats.';
COMMENT ON FUNCTION public.careerjet_sync_duplicate_external_ids() IS 'DEPRECATED: unik indeks på (source, source_external_id) gjør duplikater umulige.';
COMMENT ON FUNCTION public.careerjet_sync_count_missing_raw_payload() IS 'DEPRECATED: erstattet av admin_sync_stats.';
COMMENT ON FUNCTION public.careerjet_sync_external_id_prefix_counts() IS 'DEPRECATED: erstattet av admin_sync_stats.';
COMMENT ON FUNCTION public.careerjet_sync_last_seen_stats() IS 'DEPRECATED: erstattet av admin_sync_stats.';