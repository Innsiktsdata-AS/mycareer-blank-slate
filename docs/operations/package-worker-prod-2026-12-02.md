# Persistent package worker on Prod

The Docker client on Prod holds one authenticated HTTPS request open per package step (180-second client timeout). The published preflight returned HTTP200 after135.16seconds from this exact Docker client. No router ports are opened. The worker secret is mounted from a private file, never in Git or logs.

The client uses restart policy `unless-stopped`, a read-only filesystem, no published ports, and waits for an in-flight request during normal shutdown. macOS FileVault unlock and Docker Desktop startup remain prerequisites after reboot; full machine reboot has not been tested.

The browser now only polls package state. It must not claim model work because closing the page could exhaust attempts. The managed schedule `application-package-safety-net-5min` has been paused and confirmed inactive by Lovable. Do not enable this short-timeout executor alongside the persistent client.

Prod deployment: `/Users/henrikvaage/services/karrierenmin-worker/`. Compose source: `source/deploy/application-package-worker/compose.yaml`. Set `WORKER_SECRET_FILE` to the private `secrets/worker_secret` file when managing the compose project `karrierenmin-worker`.

The client is running, but the application feature flag remains OFF. Observed responses: HTTP503, worked=false. Successful polling with the flag off is not evidence of successful model processing.

Verified locally after removing browser execution:755 ordinary tests, TypeScript, targeted lint and two browser tests including approved Word download. On 2 December the three isolated paid scenarios completed: general Norwegian CV, Norwegian advert-tailored CV/letter, and English CV/letter with meaningful text revision, invalidated approval/assessment, renewed assessment and Word exports. The initial English run stopped at an over-conservative cumulative reservation; the same package was resumed after verified usage settlement. No production test data were created. 39 calls, estimated USD 1.1985908; provider billing remains authoritative. The private budget ledger retains all calls and enforces USD 10 with conservative reservations and double-price settlement only for verified token usage.

Final offline integration run: 104 passed, 13 opt-in tests skipped. An additional isolated HTTPS lifecycle test passed: the exact persistent worker client processed the queue without a browser, restarted, and completed a CV with at most one active request. This uses the real local database/worker with synthetic model responses; it is not evidence of a production user job. Published appserver preflight from Prod returned 200 on 2 December. Full Mac reboot remains untested.

Rollback: disable APPLICATION_PACKAGE_ENABLED and stop the worker container. Preserve all package data. Keep the old cron executor paused.
