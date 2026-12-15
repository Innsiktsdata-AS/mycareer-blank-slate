# KM-02A machine access and scheduler handover

Prepared only. The PR creates no GitHub identity, deploy key, database account, production permit or running schedule. Independent review and an explicit cutover decision must precede operational changes. The owner retains the personal administrator account. No identity may combine repository writing with production execution.

## Dedicated identities

| Boundary | Worker | Prod |
|---|---|---|
| OS and Codex | Dedicated local development user | Separate local operator with read-only release tree |
| GitHub | Separate user with repository Write, no Maintain/Admin | Different user with Read only |
| Database | Disposable tests and approved metadata broker | Separate observer, worker and authorized migration identities |
| Jobs | No secrets, scheduler or production processes | One package worker and one career scheduler |

For each machine use the corresponding local OS account. Use a private directory ~/.config/karrierenmin and a private subdirectory gh-worker or gh-prod (0700). The files role and github-id in the parent must be 0600. Set role to Worker or Prod and github-id to the independently verified numeric GitHub account ID. Use the corresponding GH_CONFIG_DIR when signing into gh with the dedicated identity. Keep credentials in the account's protected credential store. Never copy the owner's gh configuration, tokens or production files. No sharing of OS accounts, unrestricted Lovable connectors, keychains or writable checkouts between roles.

Run `node scripts/activation/machine-access.mjs Worker verify` or substitute Prod. The helper checks both the account ID and live repository role and tests HTTPS read access to the fixed repository. It supplies an isolated environment and resets Git credential helpers. Only Worker accepts fetch and push. Push is restricted to the current codex/ branch. Prod obtains a read-only snapshot from the separately controlled release process. Verify the mount and absence of alternate credentials separately. The CLI cannot restrict unrelated processes running as the owner. No access is inferred from a role marker or a successful synthetic test.

Use `node scripts/activation/read-machine.mjs Worker` and the corresponding Prod command to capture private evidence on each host. Prod checks its loaded launchd label and existing package container. Reconcile other schedulers, actual mounts, service identities and the last successful executions independently. See [release controls](km-02a-execution.md) for the independent signature and runtime checks. If a profile is missing or the check fails, stop before release.

## Dry run without changes

1. Read scripts/activation/read-career-cutover.sql using a restricted observer. Save the single JSON row privately. Review other schedulers and pending HTTP requests separately. The query deliberately returns no commands or secrets.
2. Prepare a private JSON object with direction (forward or rollback), observedAt (epoch ms), externals (other executor count), prod (loaded career jobs), packageWorkers, approved, reviewedHost, rollbackReady, httpDrained, stoppedAt (actual stop time in epoch ms), and twoVerifiedRuns. Use Boolean flags only for verified facts. Never populate approval from the test fixtures.
3. Run `node scripts/activation/plan-cutover.mjs DB_ROW.json OPS.json`. Observations must be at most 60 seconds old. The planner only prints a decision. BLOCK, WAIT, STOP and VERIFY_RUNS require attention. READY is a prerequisite for a separate operator action. The planner cannot grant permission or execute changes.
4. Rehearse both directions with scripts/activation/cutover-check.mjs and the PostgreSQL checks in km02a-check.mjs. These have no external HTTP side effects.

## Future coordinated cutover on Prod only

- Before stopping anything, verify the original five-minute career job and inactive package fallback, record the exact old job identity and settings privately, confirm a recoverable backup, an alert recipient, the existing Docker worker and no additional executors. Do not log cron commands. Stop on an active pause, unexpected count, incomplete visibility or missing rollback path.
- Stage but do not load deploy/career-material/no.karrierenmin.career-material.plist.example. Review the non-root service account, immutable Node 24 and checkout paths, private output directories and launchd configuration. Use a separate system service without GitHub credentials. Its role marker is /etc/karrierenmin/role (Prod). The root-owned protected directory also contains career-approved.json with enabled, host, uid, commit, endpoint and database (URL pathname). The dedicated read-only observer URL in career-observer-url must use direct TLS and have visibility for the two metadata tables. Never reuse migration credentials or grant broad access to make inspection pass. The career-token file holds the existing authorized bearer credential for the managed endpoint. Both secrets are root-owned, readable only by the dedicated service group (0640). If these boundaries cannot be established, stop.
- After separate approval, pause only the original career schedule, preserving its definition. Confirm no pending HTTP calls and no live lease. Observe a full quiet interval of at least 300 seconds from the recorded stop time, longer than the 150-second worker lease. Refresh evidence and require READY_FOR_ONE_PROD_JOB before loading one system label. Never run two schedulers as a trial. Do not touch package fallback, statistics or other jobs.
- One launchd invocation checks host, revision and read-only schedule state, then sends one POST with no redirect or immediate retry. Existing database lease and intake rules remain authoritative. Alert on nonzero exit, missing ticks, pauses or lock contention. Verify two separate successful cycles with matching Prod output and database timestamps. A recent timestamp alone does not prove execution origin. Capture fresh signed evidence for the migration only after the transition has been verified.
- Rollback after approval reverses the order. Unload the Prod label and revoke its enablement first. Confirm it is absent. Drain HTTP, wait for lease expiry and another full quiet interval. Require READY_TO_RESTORE_LEGACY before resuming only the saved schedule. Verify two cycles. If overlap or uncertain ownership is detected, freeze further activation and investigate. Never restore database grants or replay migration history as part of scheduler recovery.
