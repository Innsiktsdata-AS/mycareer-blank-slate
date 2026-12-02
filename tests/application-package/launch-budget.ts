import { readFileSync, writeFileSync, existsSync, mkdirSync, rmdirSync } from "node:fs";
import { PRIVATE } from "./local-fixture";
import { callModel } from "../../src/lib/ai-model/model.server";
import {
  PACKAGE_MODEL_POLICIES,
  reserveCallUsd,
  actualCallUsd,
  type PackageModelTask,
} from "../../supabase/functions/_shared/application-package/model-policy";
import type { ModelCallInput } from "../../src/lib/ai-model/types";
const ledgerPath = PRIVATE + "/artifacts/launch-paid-budget-20261202.json";
// Keep the audit trail across reruns. Settle verified usage with a 2x price margin;
// retain the full reservation for failed calls and unknown usage.
export async function guardedCall(input: ModelCallInput) {
  mkdirSync(ledgerPath + ".runner-lock");
  try {
    return await guardedSerialCall(input);
  } finally {
    rmdirSync(ledgerPath + ".runner-lock");
  }
}
async function guardedSerialCall(input: ModelCallInput) {
  const task = (Object.keys(PACKAGE_MODEL_POLICIES) as PackageModelTask[]).find(
    (t) => PACKAGE_MODEL_POLICIES[t].taskKey === input.profile.taskKey,
  );
  if (!task || input.maxRetries !== 0) throw new Error("unbounded_test_call");
  const policy = PACKAGE_MODEL_POLICIES[task];
  if (
    input.profile.modelId !== policy.modelId ||
    input.profile.maxTokens !== policy.maxTokens ||
    policy.maxWebSearches
  )
    throw new Error("unexpected_test_policy");
  const upperUsd =
    2 * reserveCallUsd(task, Buffer.byteLength(JSON.stringify(input), "utf8") + 16384);
  mkdirSync(ledgerPath + ".lock");
  let ledger: {
    reservedUpperUsd: number;
    calls: { task: string; upperUsd: number; settledUpperUsd?: number; [key: string]: unknown }[];
  };
  try {
    ledger = existsSync(ledgerPath)
      ? JSON.parse(readFileSync(ledgerPath, "utf8"))
      : { reservedUpperUsd: 0, calls: [] };
    if (ledger.calls.reduce((sum, c) => sum + (c.settledUpperUsd ?? c.upperUsd), 0) + upperUsd > 10)
      throw new Error("total_USD10_cap_reached");
    ledger.reservedUpperUsd += upperUsd;
    ledger.calls.push({
      task,
      upperUsd,
      startedAt: new Date().toISOString(),
      correlationId: input.correlationId,
    });
    writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), { mode: 0o600 });
  } finally {
    rmdirSync(ledgerPath + ".lock");
  }
  const result = await callModel(input);
  const record = ledger.calls.at(-1);
  Object.assign(record, {
    ok: result.ok,
    durationMs: result.durationMs,
    requestId: result.requestId,
    ...(result.ok
      ? {
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          estimatedUsd: actualCallUsd(
            task,
            result.usage.inputTokens ?? 0,
            result.usage.outputTokens ?? 0,
          ),
          ...(result.usage.inputTokens !== null &&
          result.usage.outputTokens !== null &&
          result.usage.cacheReadTokens === 0 &&
          result.usage.cacheWriteTokens === 0
            ? {
                settledUpperUsd:
                  2 * actualCallUsd(task, result.usage.inputTokens, result.usage.outputTokens),
              }
            : {}),
        }
      : { errorCode: result.errorCode, status: result.status }),
  });
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), { mode: 0o600 });
  console.log(
    JSON.stringify({
      task,
      ok: result.ok,
      durationMs: result.durationMs,
      reservedUpperUsd: ledger.reservedUpperUsd,
    }),
  );
  return result;
}
