import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { localEnvironment, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { callModel, isModelRuntimeConfigured } from "../../src/lib/ai-model/model.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
test.skipIf(process.env.RESUME_PACKAGE_REAL_AI !== "1")(
  "resume same paid package after controlled fix; existing USD2 cap retained",
  async () => {
    const { db } = localEnvironment();
    const { packageId, userId } = JSON.parse(
      readFileSync(PRIVATE + "/last-real-package.json", "utf8"),
    );
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    let view = await packageView(db, await ownPackage(db, packageId, userId));
    const report: Record<string, unknown> & {
      steps: Awaited<ReturnType<typeof runPackageStep>>[];
    } = {
      startedAt: new Date().toISOString(),
      syntheticDataOnly: true,
      packageId,
      steps: [],
      budgetUsd: 2,
    };
    const save = () =>
      writeFileSync(
        PRIVATE + "/artifacts/real-model-resume-result.json",
        JSON.stringify(report, null, 2),
      );
    const send = async (c: Record<string, unknown>) =>
      (view = await executePackageCommand(db, userId, { packageId, ...c }));
    const drain = async () => {
      for (let i = 0; i < 8; i++) {
        const r = await runPackageStep(
          db,
          { packageId, userId },
          {
            configured: isModelRuntimeConfigured,
            call: async (input) => {
              const response = await callModel(input);
              writeFileSync(
                PRIVATE + "/artifacts/test-model-response-" + input.correlationId + ".json",
                JSON.stringify(response),
                { mode: 0o600 },
              );
              return response;
            },
          },
        );
        report.steps.push(r);
        save();
        console.log("Real resume step:", r);
        if (!r.worked) break;
        if (r.status === "failed") throw new Error(JSON.stringify(r));
      }
      view = await packageView(db, await ownPackage(db, packageId, userId));
    };
    try {
      if (view.error?.retryable && view.activeRun)
        await send({ command: "retryRun", runId: view.activeRun.id });
      else if (view.cv && !view.cv.assessed)
        await send({
          command: view.cv.issues.length ? "reviewClaims" : "getAssessment",
          documentId: view.cv.documentId,
          contentHash: view.cv.contentHash,
        });
      await drain();
      report.cvIssues = view.cv?.issues;
      expect(view.cv.issues).toEqual([]);
      expect(view.cv.assessed).toBe(true);
      if (!view.cv.approved)
        await send({
          command: "approveDocumentVersion",
          documentId: view.cv.documentId,
          contentHash: view.cv.contentHash,
          revision: view.revision,
        });
      const cv = await executePackageCommand(db, userId, {
        command: "requestExport",
        packageId,
        documentId: view.cv.documentId,
        contentHash: view.cv.contentHash,
        withoutPhoto: true,
      });
      writeFileSync(PRIVATE + "/artifacts/real-cv.docx", Buffer.from(cv.export.base64, "base64"));
      report.cvPages = cv.export.pageCount;
      if (view.letter?.issues.some((i) => i.blocking)) {
        const block = view.letter.blocks.find(
          (b) => b.id === "b1" && b.text.includes(" Det er også"),
        );
        if (block) {
          await send({
            command: "updateBlock",
            documentId: view.letter.documentId,
            contentHash: view.letter.contentHash,
            block: { ...block, text: block.text.split(" Det er også")[0] },
          });
          report.manualCorrection =
            "Synthetic user removed an unsupported generalisation from motivation paragraph";
          await drain();
        }
      }
      if (!view.letter) await send({ command: "generateLetter", expectedVersion: view.version });
      else if (!view.letter.assessed)
        await send({
          command: view.letter.issues.length ? "reviewClaims" : "getAssessment",
          documentId: view.letter.documentId,
          contentHash: view.letter.contentHash,
        });
      await drain();
      report.letterIssues = view.letter?.issues;
      expect(view.letter.issues).toEqual([]);
      expect(view.letter.assessed).toBe(true);
      if (!view.letter.approved)
        await send({
          command: "approveDocumentVersion",
          documentId: view.letter.documentId,
          contentHash: view.letter.contentHash,
          revision: view.revision,
        });
      const letter = await executePackageCommand(db, userId, {
        command: "requestExport",
        packageId,
        documentId: view.letter.documentId,
        contentHash: view.letter.contentHash,
        withoutPhoto: true,
      });
      writeFileSync(
        PRIVATE + "/artifacts/real-letter.docx",
        Buffer.from(letter.export.base64, "base64"),
      );
      report.letterPages = letter.export.pageCount;
      report.passed = true;
    } finally {
      const p = await ownPackage(db, packageId, userId);
      report.spentUsd = Number(p.spent_usd);
      report.calls = p.model_calls;
      report.finishedAt = new Date().toISOString();
      report.passed ??= false;
      save();
      delete process.env.ANTHROPIC_API_KEY;
      expect(Number(p.spent_usd)).toBeLessThanOrEqual(2);
    }
  },
  900000,
);
