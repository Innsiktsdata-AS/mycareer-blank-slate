import type { ModelCallInput } from "../../src/lib/ai-model/types";
import { test, expect } from "vitest";
import { fixture, syntheticModel } from "./local-fixture";
import {
  executePackageCommand,
  ownPackage,
  packageView,
  basisFor,
} from "../../src/lib/application-package/service.server";
import { runPackageStep } from "../../src/lib/application-package/worker.server";
import { loadApprovedCareerContext } from "../../src/lib/career-facts/approved-context.server";

async function setup() {
  const f = await fixture();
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
  const port = syntheticModel();
  await send({ command: "saveIntake", intake: f.intake, startAnalysis: true });
  for (let i = 0; i < 3; i++)
    expect(
      await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, port),
    ).toMatchObject({ status: "completed" });
  view = await packageView(f.db, await ownPackage(f.db, view.id, f.userId));
  return {
    f,
    send,
    refresh: async () =>
      (view = await packageView(f.db, await ownPackage(f.db, view.id, f.userId))),
    get view() {
      return view;
    },
    port,
  };
}
function model(
  port: ReturnType<typeof syntheticModel>,
  make: (d: { item: { key: string; text: string } }) => unknown,
) {
  return {
    ...port,
    call: async (input: ModelCallInput) => {
      if (!input.profile.taskKey.endsWith("_answer_refinement")) return port.call(input);
      return {
        ok: true as const,
        text: JSON.stringify(make(JSON.parse(input.messages[0].content.slice(6)))),
        stopReason: "end_turn",
        requestId: "synthetic-dialog",
        usage: { inputTokens: 100, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
        modelId: input.profile.modelId,
        apiVersion: "2023-06-01",
        requestOptionsSnapshot: input.profile.requestOptions,
        durationMs: 1,
        retryCount: 0,
      };
    },
  };
}
const fact = (d: { item: { key: string; text: string } }, type = "skill") => ({
  key: "f1",
  answerKey: d.item.key,
  atomType: type,
  content: d.item.text,
  sourceQuote: d.item.text,
  parentId: null,
  parentFactKey: null,
  eventStart: null,
  eventEnd: null,
  eventPrecision: null,
  structuredData: {},
  isEstimate: false,
  replacesFactId: null,
});

test.each([false, true])(
  "per-card confirmation and subsequent explicit deselection=%s survive CV generation",
  async (deselect) => {
    const s = await setup(),
      { f } = s;
    const item = {
      key: "new_skill",
      target: "free",
      targetId: "",
      intent: "add",
      replacesFactId: null,
      text: "Jeg bruker Claude og MCP i daglig arbeid.",
      disposition: "answered",
    };
    await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
    expect(
      (
        (await executePackageCommand(f.db, f.userId, {
          command: "getPackage",
          packageId: s.view.id,
        })) as Awaited<ReturnType<typeof packageView>>
      ).dialog.items[0].text,
    ).toBe(item.text);
    await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
    const r = await runPackageStep(
      f.db,
      { packageId: s.view.id, userId: f.userId },
      model(s.port, (d) => ({ formulation: d.item.text, facts: [fact(d)], existingFactIds: [] })),
    );
    expect(r).toMatchObject({ status: "completed" });
    let view = await executePackageCommand(f.db, f.userId, {
      command: "getPackage",
      packageId: s.view.id,
    });
    const proposal = view.dialog.items[0].proposal;
    await expect(
      executePackageCommand(f.db, f.userId, {
        command: "acceptDialogItem",
        packageId: view.id,
        expectedVersion: view.version,
        key: item.key,
        proposalHash: proposal.hash,
      }),
    ).rejects.toThrow("confirm_facts_first");
    view = await executePackageCommand(f.db, f.userId, {
      command: "confirmFactChanges",
      packageId: view.id,
      expectedVersion: view.version,
      changes: [{ key: proposal.facts[0].key, confirm: true }],
    });
    const approved = await loadApprovedCareerContext(f.db, f.userId);
    const skill = approved.facts.find((x) => x.type === "skill")!;
    expect(skill.content).toBe(item.text);
    expect(skill.documentation).toBe("none");
    expect(skill.evidenceIds).toEqual([]);
    expect(skill.attestation).toBe("selvrapportert");
    view = await executePackageCommand(f.db, f.userId, {
      command: "acceptDialogItem",
      packageId: view.id,
      expectedVersion: view.version,
      key: item.key,
      proposalHash: proposal.hash,
    });
    // setup's sender refetches optimistic version after direct test operations.
    await s.send({
      command: "saveDialogItem",
      expectedVersion: view.version,
      expectedSourceVersion: 0,
      item: {
        ...item,
        key: "q_motivation",
        target: "question",
        targetId: "motivation",
        text: "Jeg vil arbeide med kunder.",
        intent: "wording",
      },
    });
    await s.send({ command: "proposeDialogItem", key: "q_motivation", sourceVersion: 1 });
    expect(
      await runPackageStep(
        f.db,
        { packageId: s.view.id, userId: f.userId },
        model(s.port, (d) => ({ formulation: d.item.text, facts: [], existingFactIds: [] })),
      ),
    ).toMatchObject({ status: "completed" });
    view = await executePackageCommand(f.db, f.userId, {
      command: "getPackage",
      packageId: view.id,
    });
    const motivation = view.dialog.items.find((i) => i.key === "q_motivation");
    view = await executePackageCommand(f.db, f.userId, {
      command: "acceptDialogItem",
      packageId: view.id,
      expectedVersion: view.version,
      key: motivation.key,
      proposalHash: motivation.proposal.hash,
    });
    expect(view.selectedFactIds).toContain(skill.id);
    if (deselect) {
      view = await executePackageCommand(f.db, f.userId, {
        command: "saveDialogSelection",
        packageId: view.id,
        expectedVersion: view.version,
        selectedFactIds: view.selectedFactIds.filter((id: string) => id !== skill.id),
      });
    }
    view = await executePackageCommand(f.db, f.userId, {
      command: "finishDialog",
      packageId: view.id,
      expectedVersion: view.version,
    });
    expect(view.dialog.finalizedHash).toBeTruthy();
    expect(
      await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, s.port),
    ).toMatchObject({ status: "completed" });
    view = await executePackageCommand(f.db, f.userId, {
      command: "getPackage",
      packageId: view.id,
    });
    expect(view.status).toBe("requires_input");
    expect(view.selectedFactIds.includes(skill.id)).toBe(!deselect);
    view = await executePackageCommand(f.db, f.userId, {
      command: "generateCv",
      packageId: view.id,
      expectedVersion: view.version,
    });
    for (let i = 0; i < 5; i++) {
      const run = await runPackageStep(f.db, { packageId: view.id, userId: f.userId }, s.port);
      if (!run.worked) break;
      expect(run).toMatchObject({ status: "completed" });
    }
    view = await executePackageCommand(f.db, f.userId, {
      command: "getPackage",
      packageId: view.id,
    });
    expect(view.selectedFactIds.includes(skill.id)).toBe(!deselect);
    expect(
      (await basisFor(f.db, await ownPackage(f.db, view.id, f.userId))).selectedFactIds.includes(
        skill.id,
      ),
    ).toBe(!deselect);
    expect(
      (await loadApprovedCareerContext(f.db, f.userId)).facts.some((fact) => fact.id === skill.id),
    ).toBe(true);
    expect(view.cv.assessed).toBe(true);
    expect(view.cv.issues).toEqual([]);
  },
);

test("editing a saved answer fences stale paid output, preserves history and requires renewed approval", async () => {
  const s = await setup(),
    { f } = s;
  const item = {
    key: "new_item",
    target: "free",
    targetId: "",
    intent: "add",
    replacesFactId: null,
    text: "Jeg kan prosjektledelse.",
    disposition: "answered",
  };
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  const stale = model(s.port, (d) => ({
    formulation: d.item.text,
    facts: [fact(d)],
    existingFactIds: [],
  }));
  const port = {
    ...stale,
    call: async (input: ModelCallInput) => {
      const view = await executePackageCommand(f.db, f.userId, {
        command: "getPackage",
        packageId: s.view.id,
      });
      await executePackageCommand(f.db, f.userId, {
        command: "saveDialogItem",
        packageId: view.id,
        expectedVersion: view.version,
        expectedSourceVersion: 1,
        item: { ...item, text: "Jeg kan også fasilitere workshops." },
      });
      return stale.call(input);
    },
  };
  await runPackageStep(f.db, { packageId: s.view.id, userId: f.userId }, port);
  const view = await executePackageCommand(f.db, f.userId, {
    command: "getPackage",
    packageId: s.view.id,
  });
  expect(view.dialog.items[0].sourceVersion).toBe(2);
  expect(view.dialog.items[0].proposal).toBeNull();
  expect(view.dialog.items[0].history[0].text).toBe(item.text);
  expect(view.factChanges).toEqual([]);
  await expect(
    executePackageCommand(f.db, "11111111-1111-4111-8111-111111111111", {
      command: "getPackage",
      packageId: view.id,
    }),
  ).rejects.toThrow("package_not_found");
});

test("an explicit correction creates a user-confirmed replacement and retains the historical original", async () => {
  const s = await setup(),
    { f } = s;
  const old = s.view.facts.find((x) => x.id === f.ids.role);
  const item = {
    key: "fix_role",
    target: "highlight",
    targetId: old.id,
    intent: "correct",
    replacesFactId: old.id,
    text: "Prosjektleder i Eksempel AS. Jeg ledet IT-prosjekter og kundesamarbeid.",
    disposition: "answered",
  };
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  expect(
    await runPackageStep(
      f.db,
      { packageId: s.view.id, userId: f.userId },
      model(s.port, (d) => ({
        formulation: d.item.text,
        facts: [{ ...fact(d, "role"), replacesFactId: old.id }],
        existingFactIds: [],
      })),
    ),
  ).toMatchObject({ status: "completed" });
  let v = await executePackageCommand(f.db, f.userId, {
    command: "getPackage",
    packageId: s.view.id,
  });
  const change = v.dialog.items[0].proposal.facts[0];
  await expect(
    executePackageCommand(f.db, f.userId, {
      command: "confirmFactChanges",
      packageId: v.id,
      expectedVersion: v.version,
      changes: [
        { key: change.key, confirm: true, edited: { ...change, replacesFactId: f.ids.cert } },
      ],
    }),
  ).rejects.toThrow("fact_source_cannot_change");
  v = await executePackageCommand(f.db, f.userId, {
    command: "confirmFactChanges",
    packageId: v.id,
    expectedVersion: v.version,
    changes: [{ key: change.key, confirm: true }],
  });
  const context = await loadApprovedCareerContext(f.db, f.userId);
  expect(context.facts.some((x) => x.id === old.id)).toBe(false);
  const replacement = context.facts.find((x) => x.content === item.text)!;
  expect(replacement.documentation).toBe("none");
  expect(replacement.event).toEqual({ start: "2020-01-01", end: "2025-12-31", precision: "year" });
  expect(replacement.attestation).toBe("selvrapportert");
  const original = await f.db
    .from("career_atoms")
    .select("content_no,is_active")
    .eq("id", old.id)
    .single();
  expect(original.data).toEqual({ content_no: old.content, is_active: false });
  expect(context.facts.find((x) => x.id === f.ids.achievement)?.parentId).toBe(replacement.id);
});

test("explicit unsure can finish without an AI call and legacy batched submission cannot bypass card approval", async () => {
  const s = await setup(),
    { f } = s;
  const beforeCalls = (await ownPackage(f.db, s.view.id, f.userId)).model_calls;
  await s.send({
    command: "saveDialogItem",
    expectedSourceVersion: 0,
    item: {
      key: "q_motivation",
      target: "question",
      targetId: "motivation",
      intent: "wording",
      replacesFactId: null,
      text: "",
      disposition: "unsure",
    },
  });
  await expect(
    executePackageCommand(f.db, f.userId, {
      command: "submitAnswers",
      packageId: s.view.id,
      expectedVersion: s.view.version,
      answers: [{ key: "motivation", text: "Ubekreftet innspill", disposition: "answered" }],
      selectedFactIds: s.view.selectedFactIds,
    }),
  ).rejects.toThrow("package_dialog_use_cards");
  await s.send({ command: "finishDialog" });
  expect((await ownPackage(f.db, s.view.id, f.userId)).model_calls).toBe(beforeCalls);
});

test("unchanged drafts and repeated proposal requests reuse the original job and archived notes survive intake restart", async () => {
  const s = await setup(),
    { f } = s;
  const item = {
    key: "new_item",
    target: "free",
    targetId: "",
    intent: "add",
    replacesFactId: null,
    text: "Jeg kan prosjektledelse.",
    disposition: "answered",
  };
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
  const version = s.view.version;
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 1, item });
  expect(s.view.version).toBe(version);
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  const runs = await f.db
    .from("application_package_runs")
    .select("id")
    .eq("package_id", s.view.id)
    .eq("step", "fact_changes");
  expect(runs.data).toHaveLength(1);
  await s.send({ command: "saveIntake", intake: f.intake, startAnalysis: false });
  const snapshot = await f.db
    .from("application_package_revisions")
    .select("snapshot")
    .eq("package_id", s.view.id)
    .eq("revision", s.view.revision)
    .single();
  expect(snapshot.data?.snapshot.archivedDialog.items[0].text).toBe(item.text);
});

test("a corrected prompt recovers an older failed job once without changing the answer or resetting attempts", async () => {
  const s = await setup(),
    { f } = s;
  const item = {
    key: "q_motivation",
    target: "question",
    targetId: "motivation",
    intent: "add",
    replacesFactId: null,
    text: "Jeg bruker AI daglig.",
    disposition: "answered",
  };
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  expect(
    await runPackageStep(
      f.db,
      { packageId: s.view.id, userId: f.userId },
      model(s.port, (d) => ({
        formulation: d.item.text,
        existingFactIds: [],
        facts: [fact(d)],
      })),
    ),
  ).toMatchObject({ status: "failed" });
  const old = await f.db
    .from("application_package_runs")
    .select("id,input_payload,attempt")
    .eq("package_id", s.view.id)
    .eq("step", "fact_changes")
    .single();
  expect(old.error).toBeNull();
  const { promptVersion: _oldVersion, ...oldInput } = old.data!.input_payload;
  expect(
    (
      await f.db
        .from("application_package_runs")
        .update({ input_payload: oldInput })
        .eq("id", old.data!.id)
    ).error,
  ).toBeNull();
  await s.refresh();
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  const runs = await f.db
    .from("application_package_runs")
    .select("id,attempt,status")
    .eq("package_id", s.view.id)
    .eq("step", "fact_changes");
  expect(runs.data).toHaveLength(2);
  expect(runs.data!.find((r) => r.id === old.data!.id)?.attempt).toBe(old.data!.attempt);
  expect(
    await runPackageStep(
      f.db,
      { packageId: s.view.id, userId: f.userId },
      model(s.port, (d) => ({
        formulation: d.item.text,
        existingFactIds: [],
        facts: [],
      })),
    ),
  ).toMatchObject({ status: "completed" });
  const latest = await ownPackage(f.db, s.view.id, f.userId);
  expect(latest.workflow.dialog?.items[0]).toMatchObject({
    text: item.text,
    sourceVersion: 1,
    acceptedHash: null,
  });
  expect(latest.workflow.dialog?.items[0].proposal?.facts).toEqual([]);
});

test("completion rejects an unselected formulation after fact confirmation and progresses once explicitly selected", async () => {
  const s = await setup(),
    { f } = s;
  for (const q of s.view.questions.filter((q) => q.required)) {
    await s.send({
      command: "saveDialogItem",
      expectedSourceVersion: 0,
      item: {
        key: "q_" + q.key,
        target: "question",
        targetId: q.key,
        intent: "add",
        replacesFactId: null,
        text: "",
        disposition: "unsure",
      },
    });
  }
  await s.send({
    command: "saveDialogItem",
    expectedSourceVersion: 0,
    item: {
      key: "new_skill",
      target: "free",
      targetId: "",
      intent: "add",
      replacesFactId: null,
      text: "Jeg behersker Claude.",
      disposition: "answered",
    },
  });
  await s.send({ command: "proposeDialogItem", key: "new_skill", sourceVersion: 1 });
  expect(
    await runPackageStep(
      f.db,
      { packageId: s.view.id, userId: f.userId },
      model(s.port, (d) => ({ formulation: d.item.text, existingFactIds: [], facts: [fact(d)] })),
    ),
  ).toMatchObject({ status: "completed" });
  await s.refresh();
  const proposal = s.view.dialog.items.find((i) => i.key === "new_skill").proposal;
  await s.send({
    command: "confirmFactChanges",
    changes: proposal.facts.map((f) => ({ key: f.key, confirm: true })),
  });
  await expect(s.send({ command: "finishDialog" })).rejects.toThrow(
    "package_dialog_accept_required",
  );
  await s.send({ command: "acceptDialogItem", key: "new_skill", proposalHash: proposal.hash });
  const beforeLanguage = await ownPackage(f.db, s.view.id, f.userId);
  await s.send({ command: "setDocumentLanguage", language: "en" });
  const english = await ownPackage(f.db, s.view.id, f.userId);
  expect(english.workflow).toEqual(beforeLanguage.workflow);
  expect(english.model_calls).toBe(beforeLanguage.model_calls);
  expect(english.current_revision).toBe(beforeLanguage.current_revision);
  expect((await basisFor(f.db, english)).intake).toMatchObject({
    language: "en",
    languageSource: "user",
  });
  await s.send({ command: "setDocumentLanguage", language: "no" });
  expect((await basisFor(f.db, await ownPackage(f.db, s.view.id, f.userId))).intake.language).toBe(
    "no",
  );
  await s.send({ command: "finishDialog" });
  expect(s.view.status).toBe("running");
  await expect(s.send({ command: "setDocumentLanguage", language: "en" })).rejects.toThrow(
    "package_language_change_requires_new_documents",
  );
  expect(
    await runPackageStep(f.db, { packageId: s.view.id, userId: f.userId }, s.port),
  ).toMatchObject({ status: "completed" });
  await s.refresh();
  expect(s.view.nextAction).toContain("CV");
});

test("deduplicated role retains the parent of a newly confirmed achievement", async () => {
  const s = await setup();
  const role = s.view.facts.find((entry) => entry.id === s.f.ids.role)!;
  const result = "Innførte en ny rutine for kundedialog.";
  const item = {
    key: "role_result",
    target: "free",
    targetId: "",
    intent: "add",
    replacesFactId: null,
    text: role.content + " " + result,
    disposition: "answered",
  };
  await s.send({ command: "saveDialogItem", expectedSourceVersion: 0, item });
  await s.send({ command: "proposeDialogItem", key: item.key, sourceVersion: 1 });
  expect(
    await runPackageStep(
      s.f.db,
      { packageId: s.view.id, userId: s.f.userId },
      model(s.port, (d) => ({
        formulation: d.item.text,
        existingFactIds: [],
        facts: [
          { ...fact(d, "role"), key: "role", content: role.content, sourceQuote: role.content },
          {
            ...fact(d, "achievement"),
            key: "result",
            content: result,
            sourceQuote: result,
            parentFactKey: "role",
          },
        ],
      })),
    ),
  ).toMatchObject({ status: "completed" });
  await s.refresh();
  const proposal = s.view.dialog.items.find((entry) => entry.key === item.key)!.proposal!;
  expect(proposal.facts).toHaveLength(1);
  expect(proposal.facts[0]).toMatchObject({ parentId: role.id, parentFactKey: null });
  await s.send({
    command: "confirmFactChanges",
    changes: [{ key: proposal.facts[0].key, confirm: true }],
  });
  const context = await loadApprovedCareerContext(s.f.db, s.f.userId);
  expect(context.facts.find((entry) => entry.content === result)?.parentId).toBe(role.id);
  await s.send({ command: "acceptDialogItem", key: item.key, proposalHash: proposal.hash });
  expect(s.view.dialog.items.find((entry) => entry.key === item.key)?.acceptedHash).toBe(
    proposal.hash,
  );
});
