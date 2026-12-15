// Decision support only. This module never edits cron, starts a job or sends requests.
export function transition(db, ops, now = Date.now()) {
  const age = now - Number(db.observed_ms);
  if (
    !db.visible ||
    db.definitions !== 1 ||
    db.expected !== 1 ||
    db.overlaps !== 0 ||
    ![0, 1].includes(db.legacy) ||
    !Number.isFinite(age) ||
    age < 0 ||
    age > 60000 ||
    !Number.isSafeInteger(ops.observedAt) ||
    ops.observedAt > now ||
    now - ops.observedAt > 60000 ||
    ops.externals !== 0 ||
    ![0, 1].includes(ops.prod) ||
    ops.packageWorkers !== 1
  )
    return "BLOCK_INVENTORY";
  if (db.legacy && ops.prod) return "BLOCK_OVERLAP";
  if (db.paused !== false) return "BLOCK_PAUSED";
  if (ops.approved !== true || ops.reviewedHost !== true || ops.rollbackReady !== true)
    return "BLOCK_APPROVAL";
  if (ops.direction === "rollback" && ops.prod) return "STOP_PROD_FIRST";
  if (ops.direction === "forward" && db.legacy) return "STOP_LEGACY_FIRST";
  if (ops.direction !== "forward" && ops.direction !== "rollback") return "BLOCK_DIRECTION";
  if (db.legacy || ops.prod)
    return ops.twoVerifiedRuns === true && db.recent === true ? "VERIFY_COMPLETE" : "VERIFY_RUNS";
  if (
    db.busy !== false ||
    db.recent !== false ||
    ops.httpDrained !== true ||
    !Number.isSafeInteger(ops.stoppedAt) ||
    now - ops.stoppedAt < 300000 ||
    Number(db.observed_ms) < ops.stoppedAt + 300000
  )
    return "WAIT_FOR_DRAIN";
  return ops.direction === "forward" ? "READY_FOR_ONE_PROD_JOB" : "READY_TO_RESTORE_LEGACY";
}
