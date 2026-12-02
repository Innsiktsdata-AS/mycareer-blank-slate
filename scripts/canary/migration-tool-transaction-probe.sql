-- Zero-footprint probe of the migration tool (Lovable, 2026-12-02). Always fails on purpose; nothing is applied.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SELECT set_config('lovable_probe.xid', pg_current_xact_id()::text, true);
--> statement-breakpoint
SELECT 1;
--> statement-breakpoint
DO $probe$ BEGIN
  IF current_setting('lock_timeout') <> '5s' OR current_setting('statement_timeout') <> '1min'
     OR current_setting('lovable_probe.xid', true) IS DISTINCT FROM pg_current_xact_id()::text THEN
    RAISE EXCEPTION 'probe_FAIL_not_one_transaction lock=% stmt=% first_xid=% now_xid=%',
      current_setting('lock_timeout'), current_setting('statement_timeout'),
      current_setting('lovable_probe.xid', true), pg_current_xact_id()::text;
  END IF;
END $probe$;
--> statement-breakpoint
CREATE TABLE public._lovable_migration_probe_20261202 (id integer PRIMARY KEY);
ALTER TABLE public._lovable_migration_probe_20261202 ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $probe$ BEGIN
  RAISE EXCEPTION 'probe_PASS_one_transaction_across_breakpoints lock=% stmt=% first_xid=% now_xid=% probe_table_visible=%',
    current_setting('lock_timeout'), current_setting('statement_timeout'),
    current_setting('lovable_probe.xid', true), pg_current_xact_id()::text,
    (to_regclass('public._lovable_migration_probe_20261202') IS NOT NULL);
END $probe$;
