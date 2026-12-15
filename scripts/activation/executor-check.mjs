import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { checkInventory, checkRuntime } from "./executor-policy.mjs";
import { sha256 } from "./migration-gate.mjs";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ format: "pem", type: "spki" });
const now = Date.now();
const db = {
  visible: true,
  definitions: 1,
  expected: 1,
  overlaps: 0,
  legacy: 0,
  busy: false,
  paused: false,
  recent: false,
  observed_ms: String(now),
};
const ops = {
  observedAt: now,
  externals: 0,
  prod: 0,
  packageWorkers: 1,
  approved: true,
  reviewedHost: true,
  rollbackReady: true,
  httpDrained: true,
  direction: "forward",
  startedAt: now - 320000,
  transitionId: "a".repeat(32),
  stoppedAt: now - 310000,
  stop: {
    transitionId: "a".repeat(32),
    direction: "forward",
    source: "database",
    at: now - 310000,
  },
};
const manifest = Buffer.from(
  JSON.stringify({ transitionId: ops.transitionId, host: "prod", commit: "a".repeat(40) }),
);
const valid = {
  cutover: { db, ops },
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
    careerSchedules: 0,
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
  { cutover: null },
  { cutover: { db: { ...db, paused: true }, ops } },
  { cutover: { db, ops: { ...ops, stoppedAt: 0 } } },
  {
    cutover: {
      db,
      ops: {
        ...ops,
        transitionId: "b".repeat(32),
        stop: { ...ops.stop, transitionId: "b".repeat(32) },
      },
    },
  },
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
    { careerSchedules: 1 },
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

const project = "4cf3d398-92d8-4618-910c-9be52ac97cf5";
const scheduler = "lovable-cloud";
const cloudBytes = Buffer.from(
  JSON.stringify({ host: valid.host, commit: valid.commit, project, scheduler }),
);
function verifyCloud(changes) {
  const bytes = Buffer.from(
    JSON.stringify({
      ...valid,
      cutover: undefined,
      project,
      scheduler,
      manifestSha256: sha256(cloudBytes),
      cloudCareerSchedules: 1,
      cloudIntervalMinutes: 5,
      backupVerified: true,
      rollbackReady: true,
      ...changes,
    }),
  );
  return checkInventory(bytes, sign(null, bytes, privateKey), key, cloudBytes);
}
assert.equal(verifyCloud({}).expires, valid.prod.observedAt + 60000);
for (const change of [
  { cloudCareerSchedules: 0 },
  { cloudCareerSchedules: 2 },
  { cloudIntervalMinutes: 10 },
  { project: "other" },
  { backupVerified: false },
  { rollbackReady: false },
  { prod: { ...valid.prod, careerSchedules: 1 } },
  { cutover: valid.cutover },
])
  assert.throws(() => verifyCloud(change));
console.log("PASS signed managed schedule, project binding, backup and rollback");
