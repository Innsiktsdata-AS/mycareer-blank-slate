import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { checkInventory, checkRuntime } from "./executor-policy.mjs";
import { sha256 } from "./migration-gate.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ format: "pem", type: "spki" });
const manifest = Buffer.from(JSON.stringify({ host: "prod", commit: "a".repeat(40) }));
const valid = {
  manifestSha256: sha256(manifest),
  host: "prod",
  commit: "a".repeat(40),
  observedAt: Date.now(),
  worker: {
    host: "worker",
    principal: "1".repeat(64),
    credentialKind: "fine-grained",
    grantExpiresAt: Date.now() + 600000,
    localCodex: true,
    github: "write",
    database: "metadata-only",
    isolatedTests: true,
    writeDenied: true,
    productionSecrets: 0,
    executors: 0,
    schedules: 0,
  },
  prod: {
    host: "prod",
    principal: "2".repeat(64),
    credentialKind: "deploy-key",
    grantExpiresAt: Date.now() + 600000,
    localCodex: true,
    github: "read",
    readOnlyCheckout: true,
    database: "authorized",
    migrationRole: "test_role",
    packageWorkers: 1,
    careerSchedules: 1,
    packageSchedules: 0,
    roleMountVerified: true,
  },
  otherExecutors: 0,
  cronVisibility: "all",
  cronHash: "b".repeat(64),
  auditHash: "c".repeat(64),
};
for (const machine of [valid.worker, valid.prod]) {
  machine.commit = valid.commit;
  machine.observedAt = valid.observedAt;
}
valid.worker.readOnlyCheckout = false;
const verify = (inventory, change = false) => {
  const bytes = Buffer.from(JSON.stringify(inventory));
  return checkInventory(bytes, sign(null, change ? manifest : bytes, privateKey), key, manifest);
};
const evidence = verify(valid);
assert.throws(() => verify(valid, true), /signature/);
for (const change of [
  { observedAt: 0 },
  { worker: { ...valid.worker, commit: "stale" } },
  { prod: { ...valid.prod, observedAt: 1 } },
  { commit: "wrong" },
  { manifestSha256: "wrong" },
  { cronVisibility: "partial" },
  { otherExecutors: 1 },
  ...[
    { github: "admin" },
    { grantExpiresAt: 1 },
    { credentialKind: "personal" },
    { database: "write" },
    { executors: 1 },
    { productionSecrets: 1 },
    { schedules: 1 },
    { writeDenied: false },
    { principal: valid.prod.principal },
  ].map((x) => ({ worker: { ...valid.worker, ...x } })),
  ...[
    { github: "write" },
    { credentialKind: "fine-grained" },
    { packageWorkers: 2 },
    { roleMountVerified: false },
    { careerSchedules: 0 },
    { packageSchedules: 1 },
    { readOnlyCheckout: false },
  ].map((x) => ({ prod: { ...valid.prod, ...x } })),
])
  assert.throws(() => verify({ ...valid, ...change }));
const current = {
  executor: "test_role",
  cron_hash: valid.cronHash,
  conflicts: 0,
  all_visible: true,
};
checkRuntime(current, evidence);
for (const diff of [
  { executor: "other" },
  { conflicts: 1 },
  { cron_hash: "changed" },
  { all_visible: false },
])
  assert.throws(() => checkRuntime({ ...current, ...diff }, evidence), /runtime-drift/);
console.log("PASS signed role evidence, isolation, freshness, scheduling and runtime drift");
