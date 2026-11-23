import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { localEnvironment, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test.skipIf(process.env.RUN_OWN_ANALYSIS_RECOVERY !== "1")(
  "resume the explicitly selected local package with its saved intake, stopping at user questions",
  async () => {
    const { db } = localEnvironment();
    const packageId = process.env.KARRIERENMIN_OWN_PACKAGE_ID!;
    const userId = process.env.KARRIERENMIN_OWN_USER_ID!;
    expect(packageId).toBeTruthy();
    expect(userId).toBeTruthy();
    const before = await ownPackage(db, packageId, userId);
    expect(before.status).toBe("failed");
    expect(before.intake?.processingConfirmed).toBe(true);
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    await executePackageCommand(db, userId, {
      command: "saveIntake",
      packageId,
      expectedVersion: before.version,
      intake: before.intake!,
      startAnalysis: true,
    });
    const results = [];
    for (let i = 0; i < 3; i++) {
      const result = await runPackageStep(db, { packageId, userId });
      results.push(result);
      console.log("Own analysis recovery:", result);
      if (!result.worked || result.status === "failed") break;
    }
    const after = await ownPackage(db, packageId, userId);
    const view = await packageView(db, after);
    writeFileSync(
      process.env.KARRIERENMIN_OWN_TEST_DIR! + "/analysis-recovery-result.json",
      JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          results,
          status: after.status,
          revision: after.current_revision,
          modelCalls: after.model_calls,
          spentUsd: after.spent_usd,
          questions: view.questions.length,
          error: view.error,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    expect(view.error).toBeNull();
    expect(after.status).toBe("requires_input");
    expect(view.questions.length).toBeGreaterThan(0);
    expect(view.questions.length).toBeLessThanOrEqual(5);
  },
);
