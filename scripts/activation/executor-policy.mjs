import { transition } from "./career-cutover.mjs";
import { createPublicKey, verify } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { sha256 } from "./migration-gate.mjs";

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

// Sign the exact bytes outside the checkout. Only the review public key is
// provisioned on Prod. All evidence, including identities, stays off GitHub.
export function checkInventory(bytes, signature, pem, manifestBytes, now = Date.now()) {
  const key = createPublicKey(pem);
  check(key.asymmetricKeyType === "ed25519" && verify(null, bytes, key, signature), "signature");
  const m = JSON.parse(manifestBytes);
  const e = JSON.parse(bytes);
  const { db, ops } = e.cutover ?? {};
  if (m.scheduler === "lovable-cloud") {
    check(
      e.scheduler === m.scheduler &&
        e.project === m.project &&
        e.prod?.careerSchedules === 0 &&
        now - e.prod.observedAt <= 60000 &&
        e.cloudCareerSchedules === 1 &&
        e.cloudIntervalMinutes === 5 &&
        e.backupVerified === true &&
        e.rollbackReady === true &&
        e.cutover === undefined,
      "cloud-scheduler",
    );
  } else
    check(
      ops?.direction === "forward" &&
        ops.transitionId === m.transitionId &&
        ops.observedAt <= e.observedAt &&
        Number(db?.observed_ms) <= e.observedAt &&
        e.prod?.observedAt >= ops.stoppedAt &&
        now - e.prod.observedAt <= 60000 &&
        transition(db, ops, now) === "READY_FOR_ONE_PROD_JOB",
      "cutover",
    );
  check(
    e.manifestSha256 === sha256(manifestBytes) && e.host === m.host && e.commit === m.commit,
    "release-binding",
  );
  check(
    Number.isSafeInteger(e.observedAt) &&
      e.observedAt <= now &&
      now - e.observedAt <= 30 * 60 * 1000,
    "stale-inventory",
  );
  const { worker: w, prod: p } = e;
  for (const machine of [w, p]) {
    check(
      machine.commit === m.commit &&
        Number.isSafeInteger(machine.observedAt) &&
        machine.observedAt <= e.observedAt &&
        now - machine.observedAt <= 30 * 60 * 1000,
      "machine-drift",
    );
  }
  check(
    w.readOnlyCheckout === false &&
      w.host &&
      p.host === m.host &&
      w.host !== p.host &&
      w.localCodex === true &&
      p.localCodex === true,
    "machine",
  );
  check(
    w.credentialKind === "fine-grained" &&
      p.credentialKind === "deploy-key" &&
      /^[a-f0-9]{64}$/.test(w.principal) &&
      /^[a-f0-9]{64}$/.test(p.principal) &&
      [w, p].every((x) => Number.isSafeInteger(x.grantExpiresAt) && x.grantExpiresAt > now) &&
      w.principal !== p.principal &&
      w.github === "write" &&
      p.github === "read" &&
      p.readOnlyCheckout === true,
    "repository",
  );
  check(
    w.database === "metadata-only" &&
      w.isolatedTests === true &&
      w.writeDenied === true &&
      w.productionSecrets === 0 &&
      w.executors === 0 &&
      w.schedules === 0,
    "worker",
  );
  check(
    p.database === "authorized" &&
      p.migrationRole &&
      p.packageWorkers === 1 &&
      p.careerSchedules === 0 &&
      p.packageSchedules === 0 &&
      p.roleMountVerified === true &&
      e.otherExecutors === 0 &&
      e.cronVisibility === "all",
    "executor",
  );
  check(/^[a-f0-9]{64}$/.test(e.cronHash) && /^[a-f0-9]{64}$/.test(e.auditHash), "evidence");
  if (m.scheduler === "lovable-cloud")
    return {
      migrationRole: p.migrationRole,
      cronHash: e.cronHash,
      expires: Math.min(
        p.observedAt + 60000,
        w.grantExpiresAt,
        p.grantExpiresAt,
        w.observedAt + 1800000,
      ),
    };
  return { migrationRole: p.migrationRole, cronHash: e.cronHash };
}

export function approvedInventory(manifestBytes) {
  const dir = "/etc/karrierenmin/";
  const load = (name) => {
    const file = dir + name;
    const st = lstatSync(file);
    check(
      st.uid === 0 && !(st.mode & 0o022) && (name ? st.isFile() : st.isDirectory()),
      "unsafe-file",
    );
    if (name) return readFileSync(file);
  };
  load("");
  return checkInventory(
    load("inventory.json"),
    load("inventory.sig"),
    load("review.pub"),
    manifestBytes,
  );
}

export function checkRuntime(runtime, evidence) {
  check(
    runtime.executor === evidence.migrationRole &&
      runtime.cron_hash === evidence.cronHash &&
      runtime.conflicts === 0 &&
      runtime.all_visible === true,
    "runtime-drift",
  );
}
