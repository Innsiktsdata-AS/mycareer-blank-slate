import type { ModelCallInput } from "../../src/lib/ai-model/types";
import { expect, test } from "vitest";
import { fixture, syntheticModel } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";

test("oversized drafts receive one layout repair before paid claim checking, without being approved", async () => {
  const f = await fixture(),
    base = syntheticModel();
  let view = await executePackageCommand(f.db, f.userId, {
    command: "createOrResumePackage",
    applicationId: f.appId,
  });
  const send = async (c: Record<string, unknown>) =>
    (view = await executePackageCommand(f.db, f.userId, {
      packageId: view.id,
      expectedVersion: view.version,
      ...c,
    }));
  let calls = 0;
  const port = {
    ...base,
    call: async (input: ModelCallInput) => {
      calls++;
      const response = await base.call(
        input.profile.taskKey.endsWith("_rewrite")
          ? { ...input, profile: { ...input.profile, taskKey: "application_package_cv" } }
          : input,
      );
      if (input.profile.taskKey.endsWith("_cv")) {
        const d = JSON.parse(input.messages[0].content.slice(6));
        response.text = JSON.stringify({
          blocks: [1, 2, 3, 4].map((n) => ({
            id: `experience${n}`,
            section: "experience",
            text: "Dokumentert erfaring med prosjektledelse og kundesamarbeid. ".repeat(65),
            factIds: [f.ids.role],
            requirementIds: [d.analysis.requirements[0].id],
            locked: false,
          })),
        });
      }
      return response;
    },
  };
  const step = () => runPackageStep(f.db, { packageId: view.id, userId: f.userId }, port);
  const refresh = async () =>
    (view = await packageView(f.db, await ownPackage(f.db, view.id, f.userId)));
  await send({ command: "saveIntake", intake: f.intake, startAnalysis: true });
  for (let i = 0; i < 3; i++) expect(await step()).toMatchObject({ status: "completed" });
  await refresh();
  await send({
    command: "submitAnswers",
    answers: [{ key: "motivation", text: "Jeg vil jobbe med kunder.", disposition: "answered" }],
    selectedFactIds: view.selectedFactIds,
  });
  expect(await step()).toMatchObject({ status: "completed" });
  await refresh();
  await send({ command: "generateCv" });
  expect(await step()).toMatchObject({ status: "completed" });
  expect(await step()).toMatchObject({ status: "completed" });
  await refresh();
  const original = view.cv.documentId,
    beforeCalls = calls;
  const before = await ownPackage(f.db, view.id, f.userId);
  expect(await step()).toMatchObject({ status: "completed", layoutPreflight: true });
  expect(calls).toBe(beforeCalls);
  expect((await ownPackage(f.db, view.id, f.userId)).model_calls).toBe(before.model_calls);
  expect(await step()).toMatchObject({ status: "completed" });
  await refresh();
  expect(view.cv.documentId).not.toBe(original);
  expect(view.cv.approved).toBe(false);
  await expect(
    executePackageCommand(f.db, f.userId, {
      command: "approveDocumentVersion",
      packageId: view.id,
      revision: view.cv.revision,
      documentId: view.cv.documentId,
      contentHash: view.cv.contentHash,
    }),
  ).rejects.toThrow("package_document_not_reviewed");
  expect(await step()).toMatchObject({ status: "completed" });
  expect(await step()).toMatchObject({ status: "completed" });
  await refresh();
  expect(view.cv.assessed).toBe(true);
  expect(view.cv.issues.some((i) => i.blocking)).toBe(false);
  expect(view.versions.some((v) => v.documentId === original)).toBe(true);
});
