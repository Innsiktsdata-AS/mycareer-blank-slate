import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { localEnvironment, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
test.skipIf(process.env.RUN_GENERAL_REAL_AI !== "1")(
  "English general CV continues after browser closes, uses no ad and exports reviewed Word",
  async () => {
    const { db } = localEnvironment();
    const started = JSON.parse(
      readFileSync(PRIVATE + "/artifacts/background-browser-start.json", "utf8"),
    );
    const userId = started.userId;
    const { data: p, error } = await db
      .from("application_packages")
      .select("*")
      .eq("user_id", userId)
      .eq("purpose", "general")
      .single();
    if (error) throw error;
    let view = await packageView(db, p);
    expect(view.intake.language).toBe("en");
    expect(view.intake.adText).toBe("");
    expect(view.questions.length).toBeGreaterThan(0);
    expect(view.applicationId).toBeNull();
    expect(view.status).toBe("requires_input");
    const report: Record<string, unknown> & {
      steps: Awaited<ReturnType<typeof runPackageStep>>[];
    } = {
      syntheticDataOnly: true,
      browserClosedBeforeQuestionsCompleted: true,
      packageId: p.id,
      steps: [],
    };
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    const send = async (c: Record<string, unknown>) =>
      (view = await executePackageCommand(db, userId, { packageId: p.id, ...c }));
    const drain = async () => {
      for (let i = 0; i < 8; i++) {
        const r = await runPackageStep(db, { packageId: p.id, userId });
        report.steps.push(r);
        writeFileSync(
          PRIVATE + "/artifacts/general-real-result.json",
          JSON.stringify(report, null, 2),
        );
        if (!r.worked) break;
        if (r.status === "failed") throw new Error(JSON.stringify(r));
      }
      view = await packageView(db, await ownPackage(db, p.id, userId));
    };
    try {
      await send({
        command: "submitAnswers",
        expectedVersion: view.version,
        selectedFactIds: view.selectedFactIds,
        answers: view.questions.map((q) => ({
          key: q.key,
          text: ["direction", "motivation"].includes(q.kind)
            ? "I want to work in project management with customer collaboration."
            : "",
          disposition: ["direction", "motivation"].includes(q.kind) ? "answered" : "unsure",
        })),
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
      report.issues = view.cv?.issues;
      expect(view.cv?.issues).toEqual([]);
      expect(view.cv?.assessed).toBe(true);
      expect(view.cv.blocks.some((b) => /project/i.test(b.text))).toBe(true);
      expect(view.cv.blocks.every((b) => b.requirementIds.length === 0)).toBe(true);
      await send({
        command: "approveDocumentVersion",
        documentId: view.cv.documentId,
        contentHash: view.cv.contentHash,
        revision: view.revision,
      });
      const e = await executePackageCommand(db, userId, {
        command: "requestExport",
        packageId: p.id,
        documentId: view.cv.documentId,
        contentHash: view.cv.contentHash,
        withoutPhoto: true,
      });
      writeFileSync(
        PRIVATE + "/artifacts/general-english-cv.docx",
        Buffer.from(e.export.base64, "base64"),
      );
      report.pages = e.export.pageCount;
      report.passed = true;
    } finally {
      const state = await ownPackage(db, p.id, userId);
      report.spentUsd = Number(state.spent_usd);
      report.calls = state.model_calls;
      report.passed ??= false;
      writeFileSync(
        PRIVATE + "/artifacts/general-real-result.json",
        JSON.stringify(report, null, 2),
      );
      delete process.env.ANTHROPIC_API_KEY;
    }
  },
  900000,
);
