SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Delte stillingskrav: kun lesing for klienter, skriving bare via tjenesten.
DROP POLICY IF EXISTS ora_all_linked ON public.opportunity_requirement_atoms;
CREATE POLICY ora_select_linked ON public.opportunity_requirement_atoms
  FOR SELECT TO authenticated
  USING (
    ((opportunity_id IS NOT NULL) AND EXISTS (
      SELECT 1 FROM public.user_opportunities uo
      WHERE uo.canonical_opportunity_id = opportunity_requirement_atoms.opportunity_id
        AND uo.user_id = auth.uid()))
    OR
    ((listing_id IS NOT NULL) AND EXISTS (
      SELECT 1 FROM public.user_job_listing_status uj
      WHERE uj.listing_id = opportunity_requirement_atoms.listing_id
        AND uj.user_id = auth.uid()))
  );
REVOKE ALL ON public.opportunity_requirement_atoms FROM anon, authenticated;
GRANT SELECT ON public.opportunity_requirement_atoms TO authenticated;
GRANT ALL ON public.opportunity_requirement_atoms TO service_role;

-- Koblingen bruker -> delt stilling settes av systemet, ikke av klienten.
REVOKE ALL ON public.user_opportunities FROM anon, authenticated;
GRANT SELECT, DELETE ON public.user_opportunities TO authenticated;
GRANT UPDATE (status, updated_at) ON public.user_opportunities TO authenticated;
GRANT ALL ON public.user_opportunities TO service_role;