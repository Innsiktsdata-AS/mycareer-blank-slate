# KM-02A – Migration governance and security (draft)
Baseline 14 December 2026, main 14a357685f8ca272f2eeec5c6e603323db9082d8. Activation & Intelligence 2027.

## Scope
This change is a read-only migration guard, not a migrator or a schema repair. The 25 Drizzle entries were matched by timestamp and SHA-256 to the production ledger. The historical Supabase versions do not match one-to-one; freeze the observed metadata and compare affected schema contracts instead of replaying old files. Historical discrepancy is not proof that SQL is unapplied. No private user records, connection strings or secrets belong in this baseline or receipts.

## Usage
1. Confirm the intended repository commit, database project identity and restricted connection outside this script. Do not use a test database snapshot as production evidence.
2. Export the snapshot using read-migration-ledgers.sql (single SELECT). With psql use -X -A -t -q -v ON_ERROR_STOP=1 and write its single JSON output to a private local file. Do not commit connection configuration.
3. Run: node --test scripts/activation/migration-gate.test.mjs
4. Run: node scripts/activation/migration-gate.mjs . /private/path/ledger.json
5. Preflight for a new release may supply the exact approved pending tags as additional arguments in journal order. Obtain these from a reviewed, immutable release manifest, not from an automatically inferred diff. Postflight takes no pending arguments. Exit 1 blocks the release; exit 2 indicates invalid inputs or execution failure.
6. The guard compares file hashes, journal order, the exact live prefix and frozen historical migration metadata. It does not prove schema equivalence, target identity, permissions or worker health. It does not execute SQL.

## Remaining gates before automated rollout
- Work/Cowork: compare actual columns, constraints, indexes, RLS, grants and server functions against the required email/status contracts. Inventory all direct writes and retain only legitimate user actions via an authenticated server interface. Verify with isolated A/B/anon/service-role tests; do not experiment with live user data.
- Work: use the repository's supported migration-generation workflow; no manual journal edits or historic replay. Pin commit, SQL hash, preconditions and expected postconditions in the release manifest. Test on a disposable copy, including transaction failure, lock contention, retry, restart and duplicate execution.
- Prod: sole scheduled executor, including migration runs. Preserve existing queue/lease and worker safeguards. Inventory all database cron and external workers; no disabling, restarting or duplicate scheduling before verified cutover and rollback. No new job source imports from NAV/Careerjet; user-provided email/text/PDF/links only, with lawful access and manual fallback. Preserve historical data and shared market-statistics dependencies.
- Release orchestration is not installed by this draft. Require one writer, bounded timeouts, preflight, transaction-safe application via the supported tool, postflight, functional and role/ownership tests, immutable receipt with commit and hashes, and stop/alert on drift. Never blindly mark old migrations applied or repair journal IDs.
- KM-02B consumes only server-verified events, with independent user preference and processing state. KM-03 owns E2E forwarding tests. Do not advertise integration as operational before evidence.
- Human intervention only for unavailable access or explicit high-impact production change; independent code/tests can continue. No merge/deployment in this draft.

See [KM-02A execution and review](km-02a-execution.md) for the subsequent implementation, test scope and remaining release gates.
