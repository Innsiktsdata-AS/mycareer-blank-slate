import type { ModelCallInput } from "../../src/lib/ai-model/types";
import { test, expect } from "vitest";
import { fixture, syntheticModel } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test("dialogue headroom keeps both the call limit and unchanged USD2 reservation fence", async () => {
  for (const budgetCase of ["calls", "usd"]) {
    const f = await fixture(),
      port = syntheticModel();
    let calls = 0;
    const counted = {
      ...port,
      call: async (input: ModelCallInput) => {
        calls++;
        return port.call(input);
      },
    };
    let view = await executePackageCommand(f.db, f.userId, {
      command: "createOrResumePackage",
      applicationId: f.appId,
    });
    view = await executePackageCommand(f.db, f.userId, {
      command: "saveIntake",
      packageId: view.id,
      expectedVersion: view.version,
      intake: f.intake,
      startAnalysis: true,
    });
    const patch = budgetCase === "calls" ? { model_calls: 31 } : { spent_usd: 1.999 };
    expect(
      (await f.db.from("application_packages").update(patch).eq("id", view.id)).error,
    ).toBeNull();
    if (budgetCase === "calls") {
      expect(
        await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, counted),
      ).toMatchObject({ status: "completed" });
      expect(calls).toBe(1);
    }
    expect(
      await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, counted),
    ).toMatchObject({ status: "failed", code: "budget_exceeded" });
    const stored = await ownPackage(f.db, view.id, f.userId);
    expect(stored.spent_usd).toBeLessThanOrEqual(2);
    expect(stored.reserved_usd).toBe(0);
    expect(stored.model_calls).toBe(budgetCase === "calls" ? 32 : 0);
    expect(calls).toBe(budgetCase === "calls" ? 1 : 0);
  }
});
