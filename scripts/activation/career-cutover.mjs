// Decision support only. Keep the stop record distinct from current observations.
const stamp = (value) => Number.isSafeInteger(value) && value > 0;
const fresh = (t, now) => stamp(t) && stamp(now) && t <= now && now - t <= 60000;

export function validSnapshot(db, now) {
  return (
    db?.visible === true &&
    db.definitions === 1 &&
    db.expected === 1 &&
    db.overlaps === 0 &&
    [0, 1].includes(db.legacy) &&
    [db.busy, db.paused, db.recent].every((v) => typeof v === "boolean") &&
    typeof db.observed_ms === "string" &&
    /^[1-9]\d{12}$/.test(db.observed_ms) &&
    fresh(Number(db.observed_ms), now)
  );
}

export function transition(db, ops, now = Date.now()) {
  if (
    !validSnapshot(db, now) ||
    !fresh(ops?.observedAt, now) ||
    ops.externals !== 0 ||
    ![0, 1].includes(ops.prod) ||
    ops.packageWorkers !== 1
  )
    return "BLOCK_INVENTORY";
  if (db.legacy && ops.prod) return "BLOCK_OVERLAP";
  if (db.paused) return "BLOCK_PAUSED";
  if (ops.approved !== true || ops.reviewedHost !== true || ops.rollbackReady !== true)
    return "BLOCK_APPROVAL";
  if (!["forward", "rollback"].includes(ops.direction)) return "BLOCK_DIRECTION";
  if (ops.direction === "rollback" && ops.prod) return "STOP_PROD_FIRST";
  if (ops.direction === "forward" && db.legacy) return "STOP_LEGACY_FIRST";
  const { stop, transitionId, startedAt, stoppedAt } = ops;
  if (
    typeof transitionId !== "string" ||
    !/^[a-f0-9]{32}$/.test(transitionId) ||
    stop?.transitionId !== transitionId ||
    stop.direction !== ops.direction ||
    stop.source !== (ops.direction === "forward" ? "database" : "prod") ||
    !stamp(startedAt) ||
    now - startedAt > 1800000 ||
    !stamp(stoppedAt) ||
    stoppedAt !== stop.at ||
    stoppedAt < startedAt ||
    stoppedAt > Math.min(ops.observedAt, Number(db.observed_ms))
  )
    return "BLOCK_STOP_EVIDENCE";
  if (
    ops.httpDrained !== true ||
    Math.min(ops.observedAt, Number(db.observed_ms)) - stoppedAt < 300000
  )
    return "WAIT_FOR_DRAIN";
  if (db.legacy || ops.prod)
    return ops.twoVerifiedRuns === true && db.recent ? "VERIFY_COMPLETE" : "VERIFY_RUNS";
  if (db.busy || db.recent) return "WAIT_FOR_DRAIN";
  return ops.direction === "forward" ? "READY_FOR_ONE_PROD_JOB" : "READY_TO_RESTORE_LEGACY";
}
