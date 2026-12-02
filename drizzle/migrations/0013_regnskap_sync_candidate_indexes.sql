CREATE INDEX IF NOT EXISTS idx_rss_ok_next_attempt
  ON reg.regnskap_sync_status (next_attempt_at, last_checked_at)
  WHERE status = 'ok';

CREATE INDEX IF NOT EXISTS idx_rss_legacy_last_checked
  ON reg.regnskap_sync_status (last_checked_at)
  WHERE status IN ('retry_later', 'ingen_regnskap');

CREATE INDEX IF NOT EXISTS idx_rss_not_found_last_checked
  ON reg.regnskap_sync_status (last_checked_at)
  WHERE status = 'not_found';

-- Exact duplicate of regnskap_sync_status_pkey (organisasjonsnummer).
DROP INDEX IF EXISTS reg.idx_regnskap_sync_orgnr;