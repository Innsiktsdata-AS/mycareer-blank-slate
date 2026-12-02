# Persistent package worker on Prod

The Docker client on Prod holds one authenticated HTTPS request open per package step (180-second client timeout). The published preflight returned HTTP200 after135.16seconds from this exact Docker client. No router ports are opened. The worker secret is mounted from a private file, never in Git or logs.

The client uses restart policy `unless-stopped`, a read-only filesystem, no published ports, and waits for an in-flight request during normal shutdown. macOS FileVault unlock and Docker Desktop startup remain prerequisites after reboot; full machine reboot has not been tested.

The browser now only polls package state. It must not claim model work because closing the page could exhaust attempts. The managed schedule `application-package-safety-net-5min` has been paused and confirmed inactive by Lovable. Do not enable this short-timeout executor alongside the persistent client.

Prod deployment: `/Users/henrikvaage/services/karrierenmin-worker/`. Compose source: `source/deploy/application-package-worker/compose.yaml`. Set `WORKER_SECRET_FILE` to the private `secrets/worker_secret` file when managing the compose project `karrierenmin-worker`.

The client is running, but the application feature flag remains OFF. Observed responses: HTTP503, worked=false. Successful polling with the flag off is not evidence of successful model processing.

Verified locally after removing browser execution:755 ordinary tests, TypeScript, targeted lint and two browser tests including approved Word download. Model tests and a real queue lifecycle are still outstanding. No paid calls have been made in this activation run.

Rollback: disable APPLICATION_PACKAGE_ENABLED and stop the worker container. Preserve all package data. Keep the old cron executor paused.
