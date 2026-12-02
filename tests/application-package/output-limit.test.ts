import { test, expect } from "vitest";
import { fixture, syntheticModel } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test("output limit preserves intake, exposes the actual cause and never accepts partial analysis", async () => {
  const f = await fixture();
  const p = await executePackageCommand(f.db, f.userId, {
    command: "createOrResumePackage",
    applicationId: f.appId,
  });
  await executePackageCommand(f.db, f.userId, {
    command: "saveIntake",
    packageId: p.id,
    expectedVersion: p.version,
    intake: f.intake,
    startAnalysis: true,
  });
  const normal = syntheticModel();
  const result = await runPackageStep(
    f.db,
    { packageId: p.id, userId: f.userId },
    {
      configured: normal.configured,
      call: async (input) => ({ ...(await normal.call(input)), stopReason: "max_tokens" }),
    },
  );
  expect(result).toMatchObject({ status: "failed", code: "model_output_limit" });
  const saved = await ownPackage(f.db, p.id, f.userId);
  expect(saved.intake).toMatchObject(f.intake);
  const view = await packageView(f.db, saved);
  expect(view.error?.message).toContain("lengdegrensen");
  expect(view.analysis).toBeNull();
});
