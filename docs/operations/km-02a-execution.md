# KM-02A execution and review

Draft pending a new independent review. Only Prod may perform approved production work. This document grants no permission to merge, schedule, deploy or delete production data.

| Capability | Worker | Prod |
|---|---|---|
| Local Codex | Required | Required |
| Source and GitHub | Read and write, no administrative role | Read only |
| Disposable PostgreSQL | Required | Optional |
| Production database | Metadata reads as needed | Authorized writes |
| Production workers, migrations, cron | None | Sole executor |

## Source contract

Job scoring selects job_leads owned by the caller. A manual import must have a manual URL or paste label and no mail FK. PDF uses the paste label. Email requires the same user's forwarding import. Mailbox and career material are excluded. A lead retained after mail removal loses its proof of forwarding and is no longer eligible for automatic rescoring. Archive filters keep existing NAV and Careerjet history visible. New scoring requests for those sources or their legacy IDs are rejected. The default and free-text search exclude that archive. Do not repurpose shared market or registry data. Separate legacy feed retirement remains outside the scoring change.

## Reproduce on Worker

Use Node 24.14.1 or later in the 24 series, npm ci and PostgreSQL 17 tools. Place Worker on its own line in the private user file ~/.config/karrierenmin/role. The optional user-local Node installation is under ~/.local/share/karrierenmin/node24. Run scripts/activation/worker-check.sh. The launcher uses an empty temporary HOME and clears inherited environment settings. This limits accidental use of credentials but cannot sandbox programs run as the same OS user.

The database check creates a private socket-only cluster. It installs a catalog-derived subset with synthetic users, four ingestion tables, three verified function bodies and projected FK consumers. It tests account deletion both before and after retention, cross-owner preservation, attachments, integration links, documents, lead evaluations and package links. It also tests invalid ownership, conflicting schedules, signed inventory validation and receipt recovery. No database URL is accepted. This does not rehearse external storage, GoTrue, every application trigger or a full hosted schema.

## Operational evidence required before release

1. Follow the [credential binding procedure](km-02a-handover.md). Keep the personal owner account separate from local execution. Worker uses a scoped token and restricted metadata broker. Prod uses a read-only deploy key, a read-only release tree and separately managed execution credentials. Never give Docker control to the migration process.
2. Run node scripts/activation/read-machine.mjs Worker or Prod locally under the applicable identity. Keep output private. Review live key registration and token scopes before signing. Prod checks its loaded scheduler and read-only role mount. Verify alternate credential paths, the full mount and external schedulers separately. Use Node 24 in the reviewed release tree. Neither psql nor gh is required by the Prod migration client.
3. Reconcile Docker, launch services, database cron and external schedulers. Verify one Prod package worker and one Prod career scheduler, with no package fallback or other executor. Record the last successful execution per host. Coordinate any cutover separately after review. An active database schedule for career material, job email or package work blocks this migration. Never start another copy for testing. The read-executor.sql query requires full cron visibility and returns only role, conflict count and inventory hash. Any change to the hash requires renewed review.
4. Validate a restorable backup. Rehearse against an equivalent private schema with matching Postgres version, roles, triggers and search path. Run read-email-fingerprint.sql before and after. Check existing orphan counts, retention effects, downstream user deletion, hosted sandbox compatibility and lock duration. No test fingerprint may be substituted for an approved target fingerprint.
5. On Prod only, after authorization, provision /etc/karrierenmin/role containing Prod, the approval files below and the independent review public key. Directory and files must be root-owned without group or other write access. Mount the role file read-only for the existing package worker. Keep worker and migration credentials separate. Use a private writable /var/db/karrierenmin for receipt exports.

### Approval files

- km02a-approved.json requires role (Prod), host (exact hostname), reviewed and soleExecutor (both true), endpoint (direct TLS host and port), database (URL pathname with leading slash), commit (full approved Git SHA), tag (0025_km02a_email_security), hash (SQL SHA-256), before and after (approved catalog fingerprints). Use the verified project endpoint and a dedicated account, never a shared pooler.
- inventory.json follows the shape in scripts/activation/executor-check.mjs. Replace all sample values using the private machine reports and verified access and scheduler evidence. Include the exact manifest byte digest in manifestSha256, the private evidence bundle digest in auditHash, the full schedule digest in cronHash and UTC epoch milliseconds in observedAt. Include migrationRole under prod. Evidence expires after 30 minutes. The independent reviewer signs the exact inventory bytes with Ed25519. Install the raw signature as inventory.sig and the PEM public key as review.pub. The signing key stays outside both the checkout and the executor. No real inventory or approval ships with this branch.
- Run node scripts/activation/km02a-release.mjs from the clean approved revision only. The single deployment job supplies KM_ROLE=Prod and KM_PROD_MIGRATION_URL privately and removes PG overrides. Configure an outer timeout and alerts on any nonzero exit. The runner checks the actual database principal and schedule inventory at both transaction boundaries. The signed report attests external checks at review time. It is not a continuous host monitor.

## Transaction and recovery

The migration takes exclusive table locks with a short lock timeout. Drizzle runs under the transaction advisory lock in a nested savepoint. Failed preflight, foreign-key validation or postflight leaves the schema and journal unchanged. The new receipt in drizzle.km_release_receipts is inserted in the same transaction as the migration. It records the original revision, SQL hash, final schema hash and time. Preserve private exports in independently protected storage.

Exit 3 means commit succeeded but export failed. Alert Prod, inspect the private record and restore the export path. Retry with the same approved manifest and renewed evidence if necessary. The retry verifies the ledger and stored record and exports the original timestamp. Never overwrite conflicting exports. Other failures can include uncertain connection loss during commit. Inspect the private ledger before acting. If smoke tests fail after commit, stop and use an independently reviewed corrective migration or separately authorized restore. Never edit ledger rows or automatically restore broad grants.

## Catalog and call paths checked on 14 December 2026

- User-scoped mailbox sync and its UI were the direct source insert path. Removed both. Unused provider adapters remain disconnected. AI integration preferences remain separate. The authenticated integrations API and career server functions resolve active aliases and call the admin provisioner. Disabled aliases fail closed. Uniqueness covers tokens and one source per user per mode. No public rotation or reactivation API was added.
- The verified webhook looks up an active alias with the admin client and dispatches by intake_mode alone. Forwarding goes to job-leads/ingest.ts for import insert, deduplication, status and lead registration. Career intake goes to career-material/inbound.server.ts. Queries read owner-visible delivery failures. Rate events are separate. Claim and finalize write deliveries and attempts. Attachment registration reads deliveries. All three public functions were invoker functions owned by the table owner with service execution and no client execution. Four update timestamp triggers were present. No public referencing view, column ACL or client role membership was observed. Dynamic SQL and external clients require separate operational review.
- The four tables had 67 columns in total across the catalog fixture (verify against the current fingerprint), RLS, owner reads and six additional write policies on sources/imports. Migration 0025 replaces policies with owner SELECT for authenticated and grants only CRUD to service. Removes anonymous, PUBLIC and sandbox access, including a sandbox role with RLS bypass. Check the hosted editor dependency before rollout. The original 52 deviations omit sandbox and MAINTAIN. No table data is rewritten.
- Legacy connection deletion cascades to sources and nulls import and lead links. Client DELETE and TRUNCATE are revoked on the parent. Sources cascade to deliveries and null import and integration links. Deliveries cascade to attempts and attachments and null intake links. Document deletion cascades to intakes. Auth deletion by delete-account uses the admin client. Two previously absent owner constraints on leads and connections now cascade on auth deletion. This changes future deletion semantics and must be reviewed. Existing ownerless rows stop the migration without any cleanup.
- Imported mail retention defaults to 30 days. The two former composite SET NULL actions would clear mandatory user IDs. The proposed PostgreSQL 15+ constraints clear only imported_job_email_id. No retention schedule or data purge is installed.

See [machine profiles and career scheduler handover](km-02a-handover.md) for the isolated Git transport, evidence collection, quiet interval and rollback.
