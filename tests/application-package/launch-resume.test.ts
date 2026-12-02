import { test, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { localEnvironment, PRIVATE } from "./local-fixture";
import { guardedCall } from "./launch-budget";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import { isModelRuntimeConfigured } from "../../src/lib/ai-model/model.server";
test.skipIf(process.env.RUN_LAUNCH_RESUME !== "1")(
  "finish the same English package and verify meaningful revision",
  async () => {
    const { db } = localEnvironment();
    const prior = JSON.parse(
      readFileSync(PRIVATE + "/artifacts/launch-package-en-revision.json", "utf8"),
    );
    const { data: p, error } = await db
      .from("application_packages")
      .select("user_id")
      .eq("id", prior.packageId)
      .single();
    if (error || !p) throw Error("isolated_package_missing");
    const userId = p.user_id;
    let view = await packageView(db, await ownPackage(db, prior.packageId, userId));
    const send = async (c: Record<string, unknown>) =>
      (view = await executePackageCommand(db, userId, { packageId: view.id, ...c }));
    const report: Record<string, unknown> & {
      steps: Awaited<ReturnType<typeof runPackageStep>>[];
    } = { packageId: view.id, startedAt: new Date().toISOString(), steps: [] };
    const save = () =>
      writeFileSync(PRIVATE + "/artifacts/launch-en-resume.json", JSON.stringify(report, null, 2), {
        mode: 0o600,
      });
    const drain = async () => {
      for (let i = 0; i < 12; i++) {
        const r = await runPackageStep(
          db,
          { packageId: view.id, userId },
          { configured: isModelRuntimeConfigured, call: guardedCall },
        );
        report.steps.push(r);
        save();
        if (!r.worked) break;
        if (r.status === "failed") throw Error(JSON.stringify(r));
      }
      view = await packageView(db, await ownPackage(db, view.id, userId));
    };
    process.env.ANTHROPIC_API_KEY = readFileSync(PRIVATE + "/anthropic-test-key", "utf8").trim();
    try {
      if (view.error?.retryable && view.activeRun)
        await send({ command: "retryRun", runId: view.activeRun.id });
      await drain();
      expect(view.letter?.assessed).toBe(true);
      expect(view.letter?.issues).toEqual([]);
      const old = view.letter;
      await send({
        command: "approveDocumentVersion",
        documentId: old.documentId,
        contentHash: old.contentHash,
        revision: view.revision,
      });
      const block = view.letter.blocks.find((b) => b.text.length > 40)!;
      // A synthetic user shortens an existing paragraph. No new factual claim is introduced.
      const firstSentence = block.text.match(/^.+?[.!?](?:\s|$)/)?.[0]?.trim();
      const changed =
        firstSentence && firstSentence !== block.text.trim()
          ? firstSentence
          : block.text.replace(/\s+/g, " ").trim() + "\nThank you for considering my application.";
      expect(changed).not.toBe(block.text);
      await send({
        command: "updateBlock",
        documentId: old.documentId,
        contentHash: old.contentHash,
        block: { ...block, text: changed, locked: true },
      });
      expect(view.letter.contentHash).not.toBe(old.contentHash);
      expect(view.letter.approved).toBe(false);
      expect(view.letter.assessed).toBe(false);
      report.revision = {
        oldHash: old.contentHash,
        newHash: view.letter.contentHash,
        approvalInvalidated: true,
        assessmentInvalidated: true,
      };
      save();
      await drain();
      if (!view.letter.assessed) {
        await send({
          command: view.letter.issues.length ? "reviewClaims" : "getAssessment",
          documentId: view.letter.documentId,
          contentHash: view.letter.contentHash,
        });
        await drain();
      }
      expect(view.letter.assessed).toBe(true);
      expect(view.letter.issues).toEqual([]);
      for (const kind of ["cv", "letter"] as const) {
        const doc = view[kind]!;
        if (!doc.approved)
          await send({
            command: "approveDocumentVersion",
            documentId: doc.documentId,
            contentHash: doc.contentHash,
            revision: view.revision,
          });
        const out = await executePackageCommand(db, userId, {
          command: "requestExport",
          packageId: view.id,
          documentId: doc.documentId,
          contentHash: doc.contentHash,
          withoutPhoto: true,
        });
        writeFileSync(
          PRIVATE + "/artifacts/launch-package-en-revision-" + kind + ".docx",
          Buffer.from(out.export.base64, "base64"),
          { mode: 0o600 },
        );
        report[kind + "Pages"] = out.export.pageCount;
      }
      report.passed = true;
    } finally {
      report.passed ??= false;
      report.finishedAt = new Date().toISOString();
      save();
      delete process.env.ANTHROPIC_API_KEY;
    }
  },
  1800000,
);
