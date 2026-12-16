-- Disposable cluster only, inside km02b-check.sh's rollback transaction.
DO $guard$
BEGIN
  IF current_user <> 'km_test' OR inet_server_addr() IS NOT NULL
    OR to_regprocedure('pg_temp.events(uuid,uuid,timestamptz)') IS NULL THEN
    RAISE EXCEPTION 'isolated fixture required';
  END IF;
  ASSERT (SELECT md5(prosrc) FROM pg_proc WHERE proname='inbound_email_claim_delivery')
    IS NOT DISTINCT FROM '2e89e182479dcb7c8d7cffa2c7dbc517';
  ASSERT (SELECT md5(prosrc) FROM pg_proc WHERE proname='inbound_email_finalize_delivery')
    IS NOT DISTINCT FROM 'ea3d9e958509c373bfc7162d3562fe2e';
END
$guard$;

CREATE SCHEMA km_fixture;
GRANT USAGE ON SCHEMA km_fixture TO service_role;
CREATE TABLE km_fixture.forwarding_receipts (
  owner_id uuid REFERENCES auth.users ON DELETE CASCADE,
  event_kind text CHECK (event_kind='forwarding_accepted'),
  delivery_id uuid,
  accepted_at timestamptz NOT NULL,
  PRIMARY KEY(owner_id,event_kind,delivery_id)
);
REVOKE ALL ON FUNCTION pg_temp.events(uuid,uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pg_temp.events(uuid,uuid,timestamptz) TO service_role;
GRANT SELECT, INSERT ON km_fixture.forwarding_receipts TO service_role;
GRANT SELECT ON job_leads TO service_role;

-- Model a server-only transaction after signature verification. No backfill.
CREATE FUNCTION pg_temp.accept_forwarding(
  owner_id uuid, delivery uuid, token text, mail uuid, cutoff timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $body$
DECLARE
  result text;
BEGIN
  IF NOT EXISTS (
    SELECT FROM public.inbound_email_deliveries d
    JOIN public.email_job_sources s ON s.id=d.email_job_source_id AND s.user_id=d.user_id
    WHERE d.id=delivery AND d.user_id=owner_id AND s.intake_mode='forwarding'
    FOR UPDATE OF d
  ) THEN RETURN 'unavailable'; END IF;
  SELECT status INTO STRICT result FROM public.inbound_email_finalize_delivery(
    delivery,token,'accepted',NULL,mail
  );
  IF result IS DISTINCT FROM 'finalized' THEN RETURN result; END IF;
  INSERT INTO km_fixture.forwarding_receipts
    SELECT owner_id,'forwarding_accepted',e.delivery_id,e.accepted_at
    FROM pg_temp.events(owner_id,delivery,cutoff) e
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'missing forwarding evidence' USING ERRCODE='P0201'; END IF;
  RETURN result;
END
$body$;
REVOKE ALL ON FUNCTION pg_temp.accept_forwarding FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pg_temp.accept_forwarding TO service_role;

DO $proof$
DECLARE
  u uuid := gen_random_uuid(); other_user uuid := gen_random_uuid();
  s uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  cutoff timestamptz := now()-interval '1 hour';
  c record; client text;
BEGIN
  FOREACH client IN ARRAY ARRAY['anon','authenticated','sandbox_exec'] LOOP
    ASSERT NOT has_function_privilege(client,'pg_temp.accept_forwarding(uuid,uuid,text,uuid,timestamptz)','EXECUTE');
    ASSERT NOT has_table_privilege(client,'km_fixture.forwarding_receipts','INSERT,SELECT,UPDATE,DELETE');
  END LOOP;
  INSERT INTO auth.users VALUES (u),(other_user);
  INSERT INTO email_job_sources(id,user_id,intake_mode,source_system,inbound_alias_token)
    VALUES(s,u,'forwarding','other',repeat('b',32));
  SET LOCAL ROLE service_role;
  SELECT * INTO STRICT c FROM public.inbound_email_claim_delivery(u,s,repeat('b',32),'resend','proof',NULL,NULL,300);
  ASSERT c.status='claimed';
  INSERT INTO imported_job_emails(id,user_id,email_job_source_id,intake_mode,source_system,provider_message_id,parse_status)
    VALUES(m,u,s,'forwarding','other','proof','parsed');
  RESET ROLE;
  UPDATE email_job_sources SET intake_mode='career_material' WHERE id=s;
  SET LOCAL ROLE service_role;
  ASSERT pg_temp.accept_forwarding(u,c.delivery_id,c.claim_token,m,cutoff)='unavailable';
  RESET ROLE;
  UPDATE email_job_sources SET intake_mode='forwarding' WHERE id=s;
  SET LOCAL ROLE service_role;
  ASSERT pg_temp.accept_forwarding(other_user,c.delivery_id,c.claim_token,m,cutoff)='unavailable';
  ASSERT pg_temp.accept_forwarding(u,c.delivery_id,'stale',m,cutoff)='lease_lost';
  BEGIN
    PERFORM pg_temp.accept_forwarding(u,c.delivery_id,c.claim_token,m,cutoff);
    RAISE EXCEPTION 'missing lead must roll back acceptance';
  EXCEPTION WHEN SQLSTATE 'P0201' THEN NULL;
  END;
  ASSERT NOT EXISTS(SELECT FROM km_fixture.forwarding_receipts);
  ASSERT (SELECT outcome FROM inbound_email_deliveries WHERE id=c.delivery_id)='processing';
  RESET ROLE;
  INSERT INTO job_leads(user_id,imported_job_email_id) VALUES (u,m);
  SET LOCAL ROLE service_role;
  ASSERT pg_temp.accept_forwarding(u,c.delivery_id,c.claim_token,m,cutoff)='finalized';
  ASSERT pg_temp.accept_forwarding(u,c.delivery_id,c.claim_token,m,cutoff)='lease_lost';
  ASSERT (SELECT status FROM public.inbound_email_claim_delivery(u,s,repeat('b',32),'resend','proof',NULL,NULL,300))='duplicate';
  ASSERT (SELECT count(*) FROM km_fixture.forwarding_receipts)=1;
  RESET ROLE;
  DELETE FROM inbound_email_deliveries WHERE id=c.delivery_id;
  ASSERT EXISTS(SELECT FROM km_fixture.forwarding_receipts WHERE owner_id=u AND delivery_id=c.delivery_id);
  DELETE FROM job_leads WHERE user_id=u;
  DELETE FROM imported_job_emails WHERE id=m;
  DELETE FROM email_job_sources WHERE id=s;
  DELETE FROM auth.users WHERE id=u;
  ASSERT NOT EXISTS(SELECT FROM km_fixture.forwarding_receipts);
END
$proof$;
