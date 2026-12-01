import { test, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { fixture, syntheticModel, PRIVATE } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import type { ApplicationPackageView } from "../../src/lib/application-package/contract";

test("isolated authenticated package journey, ownership, version approvals and real DOCX", async () => {
  const f = await fixture();
  const { db, userId, appId } = f;
  let view = await executePackageCommand(db, userId, {
    command: "createOrResumePackage",
    applicationId: appId,
  });
  const send = async (c: Record<string, unknown>) =>
    (view = await executePackageCommand(db, userId, { packageId: view.id, ...c }));
  const baseModel = syntheticModel();
  const port = {
    ...baseModel,
    call: async (input: Parameters<typeof baseModel.call>[0]) => {
      const response = await baseModel.call(input);
      const data = JSON.parse(input.messages[0].content.slice(6));
      if (input.profile.taskKey.endsWith("_cv") && data.lockedBlocks?.length)
        response.text = JSON.stringify({ blocks: data.lockedBlocks });
      return response;
    },
  };
  const drain = async () => {
    for (let i = 0; i < 8; i++) {
      const r = await runPackageStep(db, { packageId: view.id, userId }, port);
      if (!r.worked) break;
      if (r.status === "failed") throw new Error(JSON.stringify(r));
    }
    view = await packageView(db, await ownPackage(db, view.id, userId));
  };
  await send({
    command: "saveIntake",
    expectedVersion: view.version,
    intake: f.intake,
    startAnalysis: true,
  });
  await drain();
  expect(view.status).toBe("requires_input");
  expect(view.questions).toHaveLength(1);
  expect(view.research.status).toBe("limited");
  await send({
    command: "submitAnswers",
    expectedVersion: view.version,
    answers: [
      { key: "motivation", text: "Jeg vil arbeide tettere med kunder.", disposition: "answered" },
    ],
    selectedFactIds: view.selectedFactIds,
  });
  await drain();
  expect(view.factChanges).toHaveLength(0);
  await send({ command: "generateCv", expectedVersion: view.version });
  await drain();
  expect(view.cv.assessed).toBe(true);
  expect(view.cv.issues).toEqual([]);
  expect(view.cv.approved).toBe(false);
  await send({
    command: "approveDocumentVersion",
    documentId: view.cv.documentId,
    contentHash: view.cv.contentHash,
    revision: view.revision,
  });
  expect(view.cv.approved).toBe(true);
  // Regenerate a locked CV, then verify that its locks do not leak into the letter.
  await send({
    command: "updateBlock",
    documentId: view.cv.documentId,
    contentHash: view.cv.contentHash,
    block: { ...view.cv.blocks[0], locked: true },
  });
  await drain();
  await send({ command: "generateCv", expectedVersion: view.version });
  await drain();
  expect(view.cv.blocks[0].locked).toBe(true);
  await send({
    command: "approveDocumentVersion",
    documentId: view.cv.documentId,
    contentHash: view.cv.contentHash,
    revision: view.revision,
  });
  const old = view.cv;
  await send({ command: "generateLetter", expectedVersion: view.version });
  await drain();
  expect(view.letter.assessed).toBe(true);
  await send({
    command: "approveDocumentVersion",
    documentId: view.letter.documentId,
    contentHash: view.letter.contentHash,
    revision: view.revision,
  });
  expect(view.letter.approved).toBe(true);
  const exported = await executePackageCommand(db, userId, {
    command: "requestExport",
    packageId: view.id,
    documentId: old.documentId,
    contentHash: old.contentHash,
    withoutPhoto: true,
  });
  expect(exported.export.pageCount).toBeLessThanOrEqual(2);
  writeFileSync(
    PRIVATE + "/artifacts/synthetic-cv.docx",
    Buffer.from(exported.export.base64, "base64"),
  );
  const letter = await executePackageCommand(db, userId, {
    command: "requestExport",
    packageId: view.id,
    documentId: view.letter.documentId,
    contentHash: view.letter.contentHash,
    withoutPhoto: true,
  });
  writeFileSync(
    PRIVATE + "/artifacts/synthetic-letter.docx",
    Buffer.from(letter.export.base64, "base64"),
  );
  // An edit invalidates approval; its control status survives a full reload. Locked text is still checked.
  await send({
    command: "updateBlock",
    documentId: old.documentId,
    contentHash: old.contentHash,
    block: { ...old.blocks[0], text: old.blocks[0].text + " Skapte 999% vekst.", locked: true },
  });
  await drain();
  expect(view.cv.approved).toBe(false);
  expect(view.cv.assessed).toBe(false);
  expect(view.cv.issues.some((i) => i.blocking)).toBe(true);
  await expect(
    send({
      command: "approveDocumentVersion",
      documentId: view.cv.documentId,
      contentHash: view.cv.contentHash,
      revision: view.revision,
    }),
  ).rejects.toThrow("not_reviewed");
  const reloaded = (await executePackageCommand(db, userId, {
    command: "getPackage",
    packageId: view.id,
  })) as ApplicationPackageView;
  expect(reloaded.cv?.issues.some((i) => i.blocking)).toBe(true);
  // Historical approval is kept and can be downloaded, while the edited hash cannot.
  const history = await executePackageCommand(db, userId, {
    command: "requestExport",
    packageId: view.id,
    documentId: old.documentId,
    contentHash: old.contentHash,
    withoutPhoto: true,
  });
  expect(history.export.contentHash).toBe(old.contentHash);
  await expect(
    executePackageCommand(db, crypto.randomUUID(), { command: "getPackage", packageId: view.id }),
  ).rejects.toThrow("package_not_found");
  const client = (await import("@supabase/supabase-js")).createClient(
    f.runtime.API_URL,
    f.runtime.ANON_KEY,
  );
  const creds = JSON.parse(
    (await import("node:fs")).readFileSync(PRIVATE + "/last-synthetic-user.json", "utf8"),
  );
  const { error: authError } = await client.auth.signInWithPassword({
    email: creds.email,
    password: creds.password,
  });
  expect(authError).toBeNull();
  const { data: ownRows, error: ownError } = await client.from("application_packages").select("id");
  expect(ownError).toBeNull();
  expect(ownRows?.map((x) => x.id)).toEqual([view.id]);
  const denied = await client.from("application_package_runs").select("id");
  expect(denied.error).not.toBeNull();
  writeFileSync(
    PRIVATE + "/artifacts/synthetic-flow-result.json",
    JSON.stringify(
      {
        passed: true,
        packageId: view.id,
        cvDocumentId: old.documentId,
        letterPages: letter.export.pageCount,
        cvPages: exported.export.pageCount,
        ownership: true,
        editedVersionBlocked: true,
        historicalApprovalPreserved: true,
      },
      null,
      2,
    ),
  );
}, 240000);

test("general CV uses no ad or synthetic application and reuses full review/export flow", async () => {
  const f = await fixture();
  const { db, userId } = f;
  let view = await executePackageCommand(db, userId, {
    command: "createOrResumeGeneralPackage",
  });
  const again = await executePackageCommand(db, userId, {
    command: "createOrResumeGeneralPackage",
  });
  expect(again.id).toBe(view.id);
  expect(view.applicationId).toBeNull();
  const send = async (c: Record<string, unknown>) =>
    (view = await executePackageCommand(db, userId, { packageId: view.id, ...c }));
  const port = syntheticModel();
  const drain = async () => {
    for (let i = 0; i < 8; i++) {
      const r = await runPackageStep(db, { packageId: view.id, userId }, port);
      if (!r.worked) break;
      if (r.status === "failed") throw new Error(JSON.stringify(r));
    }
    view = await packageView(db, await ownPackage(db, view.id, userId));
  };
  await send({
    command: "saveIntake",
    expectedVersion: view.version,
    intake: {
      ...f.intake,
      purpose: "general",
      adText: "",
      goal: "Prosjektledelse med kundesamarbeid",
    },
    startAnalysis: true,
  });
  await drain();
  expect(view.analysis).toBeNull();
  await send({
    command: "submitAnswers",
    expectedVersion: view.version,
    answers: view.questions.map((q) => ({
      key: q.key,
      text: "Prosjektledelse med kunder.",
      disposition: "answered",
    })),
    selectedFactIds: view.selectedFactIds,
  });
  await drain();
  await send({ command: "generateCv", expectedVersion: view.version });
  await drain();
  expect(view.cv.assessed).toBe(true);
  await send({
    command: "approveDocumentVersion",
    documentId: view.cv.documentId,
    contentHash: view.cv.contentHash,
    revision: view.revision,
  });
  const e = await executePackageCommand(db, userId, {
    command: "requestExport",
    packageId: view.id,
    documentId: view.cv.documentId,
    contentHash: view.cv.contentHash,
    withoutPhoto: true,
  });
  expect(e.export.pageCount).toBeLessThanOrEqual(2);
  await expect(send({ command: "generateLetter", expectedVersion: view.version })).rejects.toThrow(
    "job_required",
  );
  const { count } = await db
    .from("applications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  expect(count).toBe(1);
});
