CREATE OR REPLACE FUNCTION public.nav_sync_fingerprints(p_items jsonb)
RETURNS TABLE(idx integer, fp text)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  SELECT (x->>'i')::integer,
         public.opportunity_fingerprint(x->>'c', x->>'t', coalesce(x->>'l', ''))
  FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) AS x;
$$;

CREATE OR REPLACE FUNCTION public.nav_sync_apply_canonical_updates(p_items jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.canonical_opportunities c
  SET updated_at = now(),
      live_until = CASE
        WHEN x.active THEN NULL
        WHEN x.set_live_until THEN x.live_until
        ELSE c.live_until
      END,
      display_title    = CASE WHEN x.active THEN x.title    ELSE c.display_title    END,
      display_company  = CASE WHEN x.active THEN x.company  ELSE c.display_company  END,
      display_location = CASE WHEN x.active THEN x.location ELSE c.display_location END,
      display_url      = CASE WHEN x.active THEN x.url      ELSE c.display_url      END
  FROM jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) AS x(
    id uuid, active boolean, title text, company text, location text, url text,
    set_live_until boolean, live_until timestamptz
  )
  WHERE c.id = x.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.nav_sync_fingerprints(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.nav_sync_apply_canonical_updates(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nav_sync_fingerprints(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.nav_sync_apply_canonical_updates(jsonb) TO service_role;