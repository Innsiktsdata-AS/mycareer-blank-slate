import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { fixture, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import { isModelRuntimeConfigured } from "../../src/lib/ai-model/model.server";

import { guardedCall } from "./launch-budget";

for (const scenario of ["general-no", "package-no", "package-en-revision"] as const) {
  test.skipIf(process.env.RUN_PACKAGE_LAUNCH_TESTS !== "1")(
    scenario,
    async () => {
      const f = await fixture(); // refuses any non-loopback database
      const general = scenario === "general-no";
      const language = scenario === "package-en-revision" ? "en" : "no";
      process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
      let view = await executePackageCommand(
        f.db,
        f.userId,
        general
          ? { command: "createOrResumeGeneralPackage" }
          : { command: "createOrResumePackage", applicationId: f.appId },
      );
      const report: Record<string, unknown> & {
        steps: Awaited<ReturnType<typeof runPackageStep>>[];
      } = {
        scenario,
        packageId: view.id,
        startedAt: new Date().toISOString(),
        syntheticOnly: true,
        steps: [],
      };
      const save = () =>
        writeFileSync(
          PRIVATE + "/artifacts/launch-" + scenario + ".json",
          JSON.stringify(report, null, 2),
          { mode: 0o600 },
        );
      const send = async (c: Record<string, unknown>) =>
        (view = await executePackageCommand(f.db, f.userId, { packageId: view.id, ...c }));
      const drain = async () => {
        for (let i = 0; i < 12; i++) {
          const r = await runPackageStep(
            f.db,
            { packageId: view.id, userId: f.userId },
            { configured: isModelRuntimeConfigured, call: guardedCall },
          );
          report.steps.push(r);
          save();
          if (!r.worked) break;
          if (r.status === "failed") throw new Error(JSON.stringify(r));
        }
        view = await packageView(f.db, await ownPackage(f.db, view.id, f.userId));
      };
      try {
        await send({
          command: "saveIntake",
          expectedVersion: view.version,
          intake: {
            ...f.intake,
            language,
            ...(general
              ? { purpose: "general", goal: "Prosjektledelse med kundesamarbeid", adText: "" }
              : {}),
          },
          startAnalysis: true,
        });
        await drain();
        await send({
          command: "submitAnswers",
          expectedVersion: view.version,
          selectedFactIds: view.selectedFactIds,
          answers: view.questions.map((q: { key: string; kind: string }) => ({
            key: q.key,
            text: ["direction", "motivation"].includes(q.kind)
              ? language === "en"
                ? "I want to work with customers and lead IT projects."
                : "Jeg ønsker kundesamarbeid og ledelse av IT-prosjekter."
              : "",
            disposition: ["direction", "motivation"].includes(q.kind) ? "answered" : "unsure",
          })),
        });
        await drain();
        if (view.factChanges.length)
          await send({
            command: "confirmFactChanges",
            expectedVersion: view.version,
            changes: view.factChanges.map((c: { key: string }) => ({ key: c.key, confirm: false })),
          });
        await send({ command: "generateCv", expectedVersion: view.version });
        await drain();
        if (scenario === "package-en-revision" && view.cv) {
          const before = view.cv.contentHash;
          const block = view.cv.blocks[0];
          await send({
            command: "updateBlock",
            documentId: view.cv.documentId,
            contentHash: before,
            block: { ...block, text: "IT Project Manager — Customer Collaboration", locked: true },
          });
          expect(view.cv.contentHash).not.toBe(before);
          expect(view.cv.approved).toBe(false);
          expect(view.cv.assessed).toBe(false);
          await drain();
          report.revisionChecked = true;
        }
        for (const kind of general ? ["cv"] : ["cv", "letter"]) {
          if (kind === "letter") {
            await send({ command: "generateLetter", expectedVersion: view.version });
            await drain();
          }
          const doc = view[kind];
          report[kind + "Issues"] = doc?.issues;
          save();
          expect(doc?.assessed).toBe(true);
          expect(doc?.issues).toEqual([]);
          await send({
            command: "approveDocumentVersion",
            documentId: doc.documentId,
            contentHash: doc.contentHash,
            revision: view.revision,
          });
          const exported = await executePackageCommand(f.db, f.userId, {
            command: "requestExport",
            packageId: view.id,
            documentId: doc.documentId,
            contentHash: doc.contentHash,
            withoutPhoto: true,
          });
          writeFileSync(
            PRIVATE + "/artifacts/launch-" + scenario + "-" + kind + ".docx",
            Buffer.from(exported.export.base64, "base64"),
            { mode: 0o600 },
          );
          report[kind + "Pages"] = exported.export.pageCount;
        }
        report.passed = true;
      } finally {
        report.passed ??= false;
        const p = await ownPackage(f.db, view.id, f.userId);
        report.spentUsd = p.spent_usd;
        report.calls = p.model_calls;
        report.finishedAt = new Date().toISOString();
        save();
        delete process.env.ANTHROPIC_API_KEY;
      }
    },
    1_800_000,
  );
}
