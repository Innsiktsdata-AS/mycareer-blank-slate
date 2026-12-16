#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
root=$(mktemp -d /tmp/km02b.XXXXXXXX)
initdb -D "$root/db" -U km_test -A trust --no-locale -E UTF8 >/dev/null
pg_ctl -D "$root/db" -l "$root/log" -o "-h '' -k $root -p 54172" -w start >/dev/null
trap 'pg_ctl -D "$root/db" -w stop >/dev/null && test -f "$root/db/PG_VERSION" && rm -r "$root"' EXIT
{
  echo '\i scripts/activation/email-fixture.sql'
  echo 'BEGIN; SET LOCAL plpgsql.check_asserts=on;'
  echo '\i drizzle/migrations/0025_km02a_email_security.sql'
  # Extract the two RPCs only. Never replay the historical migrations.
  for rpc in inbound_email_claim_delivery inbound_email_finalize_delivery; do
    sed -n "/^CREATE OR REPLACE FUNCTION public.$rpc(/,/^[$][$];/p" supabase/migrations/20260910183624_*.sql supabase/migrations/20260910184006_*.sql
  done
  echo 'CREATE FUNCTION pg_temp.events(uuid,uuid,timestamptz) RETURNS TABLE(delivery_id uuid, accepted_at timestamptz) LANGUAGE sql AS $$'
  cat scripts/activation/read-forwarding-event.sql
  cat <<'SQL'
$$;
DO $test$
DECLARE
  cutoff timestamptz := now() - interval '1 hour';
  u uuid := gen_random_uuid(); other_user uuid := gen_random_uuid();
  s uuid := gen_random_uuid(); d uuid := gen_random_uuid(); m uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users VALUES(u),(other_user);
  INSERT INTO email_job_sources(id,user_id,intake_mode,source_system) VALUES(s,u,'forwarding','other');
  INSERT INTO imported_job_emails(id,user_id,email_job_source_id,intake_mode,source_system,provider_message_id,parse_status)
    VALUES(m,u,s,'forwarding','other','msg','parsed');
  INSERT INTO inbound_email_deliveries(id,user_id,email_job_source_id,provider,provider_message_id,alias_token,outcome,imported_job_email_id,attempt_count)
    VALUES(d,u,s,'resend','msg',repeat('a',26),'accepted',m,2);
  INSERT INTO inbound_email_delivery_attempts(delivery_id,user_id,attempt_number,outcome,finished_at)
    VALUES(d,u,1,'lease_expired',now()),(d,u,2,'accepted',now());
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  INSERT INTO job_leads(user_id,imported_job_email_id) VALUES(u,m),(u,m);
  ASSERT (SELECT count(*) FROM pg_temp.events(u,d,cutoff))=1;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(other_user,d,cutoff));
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,NULL));
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,'-infinity'));
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,now()));
  UPDATE inbound_email_deliveries SET created_at=cutoff-interval '1 second';
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_deliveries SET created_at=now();
  UPDATE imported_job_emails SET created_at=cutoff;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE imported_job_emails SET created_at=now();
  UPDATE inbound_email_delivery_attempts SET started_at=cutoff WHERE attempt_number=2;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_delivery_attempts SET started_at=now(),finished_at=now()+interval '1 day' WHERE attempt_number=2;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_delivery_attempts SET finished_at=now() WHERE attempt_number=2;
  ASSERT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_deliveries SET attempt_count=1;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_deliveries SET attempt_count=2,provider_message_id='other';
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE inbound_email_deliveries SET provider_message_id='msg';
  UPDATE email_job_sources SET intake_mode='career_material';
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  UPDATE email_job_sources SET intake_mode='forwarding';
  ASSERT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
  DELETE FROM imported_job_emails WHERE id=m;
  ASSERT NOT EXISTS(SELECT FROM pg_temp.events(u,d,cutoff));
END
$test$;
\i scripts/activation/km02b-receipt-test.sql
ROLLBACK;
SQL
} | env -i PATH="$PATH" psql -Xq -h "$root" -p 54172 -U km_test -d postgres -v ON_ERROR_STOP=1
echo 'PASS KM-02B forwarding evidence, owner, attempt, deduplication, routing, retention and atomic receipts'
