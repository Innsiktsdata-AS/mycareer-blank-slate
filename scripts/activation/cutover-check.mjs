import assert from "node:assert/strict";
import { transition } from "./career-cutover.mjs";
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
const step = (d = {}, o = {}) => transition({ ...db, ...d }, { ...ops, ...o }, now);
assert.equal(step({ legacy: 1 }), "STOP_LEGACY_FIRST");
assert.equal(step({ legacy: 1 }, { prod: 1 }), "BLOCK_OVERLAP");
for (const diff of [
  { visible: false },
  { visible: "false" },
  { observed_ms: now },
  { busy: 0 },
  { recent: null },
  { definitions: 2 },
  { expected: 0 },
  { overlaps: 1 },
  { observed_ms: String(now - 61000) },
])
  assert.equal(step(diff), "BLOCK_INVENTORY");
for (const diff of [{ prod: 2 }, { externals: 1 }, { packageWorkers: 2 }])
  assert.equal(step({}, diff), "BLOCK_INVENTORY");
assert.equal(step({ paused: true }), "BLOCK_PAUSED");
assert.equal(step({}, { approved: false }), "BLOCK_APPROVAL");
for (const diff of [{ recent: true }, { busy: true }]) assert.equal(step(diff), "WAIT_FOR_DRAIN");
assert.equal(step({}, { httpDrained: false }), "WAIT_FOR_DRAIN");
assert.equal(
  step({}, { stoppedAt: now - 290000, stop: { ...ops.stop, at: now - 290000 } }),
  "WAIT_FOR_DRAIN",
);
assert.equal(step(), "READY_FOR_ONE_PROD_JOB");
assert.equal(step({}, { prod: 1 }), "VERIFY_RUNS");
assert.equal(step({ recent: true }, { prod: 1, twoVerifiedRuns: true }), "VERIFY_COMPLETE");
assert.equal(step({}, { prod: 1, direction: "rollback" }), "STOP_PROD_FIRST");
const back = {
  direction: "rollback",
  stop: { ...ops.stop, source: "prod", direction: "rollback" },
};
assert.equal(step({ busy: true }, back), "WAIT_FOR_DRAIN");
assert.equal(step({}, back), "READY_TO_RESTORE_LEGACY");
for (const op of [ops, back]) {
  for (const at of [0, undefined, "0", now + 1, now - 400000]) {
    assert.equal(
      step({}, { ...op, stoppedAt: at, stop: { ...op.stop, at } }),
      "BLOCK_STOP_EVIDENCE",
    );
  }
  for (const diff of [
    { transitionId: "b".repeat(32) },
    { source: "unknown" },
    { direction: "other" },
  ])
    assert.equal(step({}, { ...op, stop: { ...op.stop, ...diff } }), "BLOCK_STOP_EVIDENCE");
  assert.equal(step({}, { ...op, startedAt: now - 1900000 }), "BLOCK_STOP_EVIDENCE");
  assert.equal(step({}, { ...op, observedAt: now - 20000 }), "WAIT_FOR_DRAIN");
  assert.equal(step({ observed_ms: String(now - 20000) }, op), "WAIT_FOR_DRAIN");
}
console.log("PASS cron handoff and rollback, overlap, pause, lease, freshness and drain");

import { tick } from "./career-tick.mjs";
let requests = 0;
const mock = async (url, opts) => {
  requests++;
  assert.equal(url, "https://karrierenmin.no/api/public/jobs/career-material");
  assert.equal(opts.method, "POST");
  assert.equal(opts.redirect, "error");
  assert.equal(opts.headers.Authorization, "Bearer synthetic");
  return Response.json({ ok: true, summary: { pausedNow: null, stoppedBy: null } });
};
for (const diff of [
  { legacy: 1 },
  { overlaps: 1 },
  { busy: true },
  { paused: "true" },
  { visible: false },
  { visible: "false" },
  { observed_ms: now },
  { busy: 0 },
  { recent: null },
  { observed_ms: "0" },
]) {
  let used = false;
  await assert.rejects(
    tick(
      { ...db, ...diff },
      () => {
        used = true;
        return "synthetic";
      },
      mock,
      now,
    ),
  );
  assert.equal(used, false);
}
assert.equal(requests, 0);
await tick(db, () => "synthetic", mock, now);
assert.equal(requests, 1);
await tick({ ...db, paused: true }, () => "synthetic", mock, now);
assert.equal(requests, 2);
for (const summary of [
  { skipped: "locked" },
  { pausedNow: "configuration" },
  { stoppedBy: "rate_limited", pausedNow: null },
])
  await assert.rejects(
    tick(
      db,
      () => "synthetic",
      async () => Response.json({ ok: true, summary }),
      now,
    ),
  );
console.log("PASS isolated Prod tick simulation, no live HTTP");
