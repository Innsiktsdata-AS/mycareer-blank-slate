-- KM-02B candidate for one authenticated owner ($1) and delivery ($2).
-- $3 is a server-controlled UTC cutoff recorded after verification of 0025. Never infer consent, new lead count or scoring eligibility.
SELECT d.id AS delivery_id, a.finished_at AS accepted_at
FROM public.inbound_email_deliveries d
JOIN public.email_job_sources s
  ON s.id = d.email_job_source_id AND s.user_id = d.user_id
JOIN public.inbound_email_delivery_attempts a
  ON a.delivery_id = d.id AND a.user_id = d.user_id AND a.attempt_number = d.attempt_count
JOIN public.imported_job_emails m
  ON m.id = d.imported_job_email_id AND m.user_id = d.user_id
  AND m.email_job_source_id = s.id AND m.provider_message_id = d.provider_message_id
WHERE d.user_id = $1::uuid AND d.id = $2::uuid
  AND isfinite($3::timestamptz)
  AND d.created_at > $3::timestamptz
  AND a.started_at >= d.created_at AND a.finished_at >= a.started_at
  AND m.created_at >= d.created_at AND m.created_at <= a.finished_at
  AND a.finished_at <= statement_timestamp()
  AND s.intake_mode = 'forwarding' AND m.intake_mode = 'forwarding'
  AND d.provider = 'resend' AND d.outcome = 'accepted'
  AND d.claim_token IS NULL AND d.lease_expires_at IS NULL
  AND a.outcome = 'accepted' AND a.finished_at IS NOT NULL
  AND m.parse_status = 'parsed'
  AND EXISTS (SELECT FROM public.job_leads l
              WHERE l.user_id = d.user_id AND l.imported_job_email_id = m.id);
