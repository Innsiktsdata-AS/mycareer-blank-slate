import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { callModel, isModelRuntimeConfigured } from "../../src/lib/ai-model/model.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test.skipIf(process.env.RUN_PACKAGE_REAL_AI !== "1")(
  "real paid models on synthetic isolated package, budget <= USD2",
  async () => {
    const f = await fixture();
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    const { db, userId } = f;
    let view = await executePackageCommand(db, userId, {
      command: "createOrResumePackage",
      applicationId: f.appId,
    });
    const report: Record<string, unknown> & {
      steps: Awaited<ReturnType<typeof runPackageStep>>[];
    } = {
      startedAt: new Date().toISOString(),
      syntheticDataOnly: true,
      packageId: view.id,
      userId,
      steps: [],
      budgetUsd: 2,
    };
    writeFileSync(
      PRIVATE + "/last-real-package.json",
      JSON.stringify({ packageId: view.id, userId, appId: f.appId }),
      { mode: 0o600 },
    );
    const save = () =>
      writeFileSync(
        PRIVATE + "/artifacts/real-model-flow-result.json",
        JSON.stringify(report, null, 2),
      );
    const send = async (c: Record<string, unknown>) =>
      (view = await executePackageCommand(db, userId, { packageId: view.id, ...c }));
    const drain = async () => {
      for (let i = 0; i < 8; i++) {
        const result = await runPackageStep(
          db,
          { packageId: view.id, userId },
          {
            configured: isModelRuntimeConfigured,
            call: async (input) => {
              const r = await callModel(input);
              writeFileSync(
                PRIVATE + "/artifacts/test-model-response-" + input.correlationId + ".json",
                JSON.stringify(r),
                { mode: 0o600 },
              );
              return r;
            },
          },
        );
        report.steps.push(result);
        save();
        console.log("Real package step:", result);
        if (!result.worked) break;
        if (result.status === "failed")
          throw new Error(`real_step_failed:${result.step}:${result.code}`);
      }
      view = await packageView(db, await ownPackage(db, view.id, userId));
    };
    try {
      await send({
        command: "saveIntake",
        expectedVersion: view.version,
        intake: f.intake,
        startAnalysis: true,
      });
      await drain();
      expect(view.questions.length).toBeLessThanOrEqual(5);
      await send({
        command: "submitAnswers",
        expectedVersion: view.version,
        answers: view.questions.map((q) => ({
          key: q.key,
          text:
            q.kind === "motivation"
              ? "Jeg ønsker å arbeide tett med kunder og bidra til bedre struktur i leveransene."
              : q.kind === "direction"
                ? "Jeg ønsker mer kundekontakt og tydelige prosjektmål."
                : "",
          disposition: ["motivation", "direction"].includes(q.kind) ? "answered" : "unsure",
        })),
        selectedFactIds: view.selectedFactIds,
      });
      await drain();
      if (view.factChanges.length)
        await send({
          command: "confirmFactChanges",
          expectedVersion: view.version,
          changes: view.factChanges.map((c: Record<string, unknown>) => ({
            key: c.key,
            confirm: false,
          })),
        });
      await send({ command: "generateCv", expectedVersion: view.version });
      await drain();
      report.cvIssues = view.cv?.issues;
      expect(view.cv?.issues).toEqual([]);
      expect(view.cv?.assessed).toBe(true);
      await send({
        command: "approveDocumentVersion",
        documentId: view.cv.documentId,
        contentHash: view.cv.contentHash,
        revision: view.revision,
      });
      const cv = await executePackageCommand(db, userId, {
        command: "requestExport",
        packageId: view.id,
        documentId: view.cv.documentId,
        contentHash: view.cv.contentHash,
        withoutPhoto: true,
      });
      writeFileSync(PRIVATE + "/artifacts/real-cv.docx", Buffer.from(cv.export.base64, "base64"));
      report.cvPages = cv.export.pageCount;
      await send({ command: "generateLetter", expectedVersion: view.version });
      await drain();
      report.letterIssues = view.letter?.issues;
      expect(view.letter?.issues).toEqual([]);
      expect(view.letter?.assessed).toBe(true);
      await send({
        command: "approveDocumentVersion",
        documentId: view.letter.documentId,
        contentHash: view.letter.contentHash,
        revision: view.revision,
      });
      const letter = await executePackageCommand(db, userId, {
        command: "requestExport",
        packageId: view.id,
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
      const p = await ownPackage(db, view.id, userId);
      report.spentUsd = Number(p.spent_usd);
      report.calls = p.model_calls;
      report.finishedAt = new Date().toISOString();
      report.passed ??= false;
      save();
      expect(Number(p.spent_usd)).toBeLessThanOrEqual(2);
      delete process.env.ANTHROPIC_API_KEY;
    }
  },
  900000,
);
