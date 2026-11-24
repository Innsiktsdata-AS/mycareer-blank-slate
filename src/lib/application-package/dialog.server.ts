import type { PackageDb, PackageRow } from "./storage-types";
import type { PackageCommand, DialogItem, PackageDialog } from "./contract";
import { basisFor, commit, digest } from "./service.server";
import { loadApprovedCareerContext } from "../career-facts/approved-context.server";
import { DIALOG_PROMPT_VERSION } from "./dialog-prompt.server";

export const emptyDialog = (): PackageDialog => ({
  items: [],
  activeKey: null,
  finalizedHash: null,
});
export async function executeDialogCommand(db: PackageDb, p: PackageRow, c: PackageCommand) {
  if (p.current_revision < 1 || !p.workflow.questions) throw new Error("package_dialog_not_ready");
  const dialog = structuredClone(p.workflow.dialog ?? emptyDialog());
  const basis = await basisFor(db, p);
  const context = await loadApprovedCareerContext(db, p.user_id);
  const write = (status = p.status) =>
    commit(db, p, c, { workflow: { ...p.workflow, dialog }, status });
  if (c.command === "saveDialogSelection") {
    if (c.selectedFactIds.some((id) => !context.facts.some((f) => f.id === id)))
      throw new Error("package_unknown_fact");
    dialog.finalizedHash = null;
    await commit(db, p, c, {
      workflow: { ...p.workflow, dialog, selectedFactIds: c.selectedFactIds },
    });
    return;
  }
  if (c.command === "saveDialogItem") {
    const prior = dialog.items.find((i) => i.key === c.item.key);
    if ((prior?.sourceVersion ?? 0) !== c.expectedSourceVersion)
      throw new Error("package_dialog_version_conflict");
    if (prior && (prior.target !== c.item.target || prior.targetId !== c.item.targetId))
      throw new Error("package_dialog_target_conflict");
    const input = c.item;
    if (input.target === "question" && !p.workflow.questions?.some((q) => q.key === input.targetId))
      throw new Error("package_dialog_target_not_found");
    if (
      input.target === "requirement" &&
      !p.workflow.analysis?.requirements.some((r) => r.id === input.targetId)
    )
      throw new Error("package_dialog_target_not_found");
    if (
      input.target === "highlight" &&
      !prior &&
      !context.facts.some((f) => f.id === input.targetId)
    )
      throw new Error("package_dialog_target_not_found");
    if (
      input.intent === "correct" &&
      (!input.replacesFactId || !context.facts.some((f) => f.id === input.replacesFactId))
    )
      throw new Error("package_dialog_correction_target_required");
    if (input.intent !== "correct" && input.replacesFactId)
      throw new Error("package_dialog_correction_target_required");
    const q = p.workflow.questions?.find(
      (q) => input.target === "question" && q.key === input.targetId,
    );
    if (q?.required && input.disposition === "skipped") throw new Error("package_required_answer");
    if (
      prior &&
      (Object.keys(input) as (keyof typeof input)[]).every((key) => prior[key] === input[key])
    )
      return;
    if (!prior && dialog.items.length >= 40) throw new Error("package_dialog_limit");
    const item: DialogItem = {
      ...input,
      before: input.replacesFactId
        ? ((f) => (f ? { id: f.id, type: f.type, content: f.content } : (prior?.before ?? null)))(
            context.facts.find((f) => f.id === input.replacesFactId),
          )
        : null,
      sourceVersion: (prior?.sourceVersion ?? 0) + 1,
      proposal: null,
      acceptedHash: null,
      history: prior?.history ?? [],
    };
    dialog.items = prior
      ? dialog.items.map((i) => (i.key === item.key ? item : i))
      : [...dialog.items, item];
    dialog.activeKey = item.key;
    dialog.finalizedHash = null;
    // Any later worker for the prior version is fenced by finish_dialog's sourceVersion check.
    const facts = (p.workflow.factChanges ?? []).filter(
      (f) => f.answerKey !== item.key || f.status !== "pending",
    );
    await commit(db, p, c, { workflow: { ...p.workflow, dialog, factChanges: facts } });
    return;
  }
  if (c.command === "proposeDialogItem") {
    const item = dialog.items.find((i) => i.key === c.key);
    if (!item || item.sourceVersion !== c.sourceVersion)
      throw new Error("package_dialog_version_conflict");
    if (
      !item.text.trim() ||
      !["answered", "estimate", "cannot_quantify"].includes(item.disposition)
    )
      throw new Error("package_dialog_text_required");
    const contextHash = digest(context);
    if (
      item.proposal?.sourceVersion === item.sourceVersion &&
      item.proposal.contextHash === contextHash
    )
      return;
    const priorRun = await db
      .from("application_package_runs")
      .select("id,status,input_payload")
      .eq("package_id", p.id)
      .eq("user_id", p.user_id)
      .eq("revision", p.current_revision)
      .eq("step", "fact_changes")
      .eq("input_payload->>dialogKey", item.key)
      .eq("input_payload->>sourceVersion", String(item.sourceVersion))
      .eq("input_payload->>contextHash", contextHash);
    if (priorRun.error) throw new Error("package_runs_read_failed");
    // A corrected prompt may recover a failed older run without editing the
    // user's answer or resetting its attempts. Active/current runs still dedupe;
    // the existing package-wide call and cost limits apply to every new job.
    if (
      priorRun.data?.some(
        (r) => r.status !== "failed" || r.input_payload.promptVersion === DIALOG_PROMPT_VERSION,
      )
    )
      return;
    dialog.activeKey = item.key;
    if (!item.history.some((h) => h.sourceVersion === item.sourceVersion))
      item.history.push({
        text: item.text,
        sourceVersion: item.sourceVersion,
        acceptedHash: item.acceptedHash,
      });
    await commit(
      db,
      p,
      c,
      { workflow: { ...p.workflow, dialog }, status: "running", phase: 1, next_action: "wait" },
      null,
      {
        step: "fact_changes",
        input: {
          dialogKey: item.key,
          sourceVersion: item.sourceVersion,
          contextHash,
          promptVersion: DIALOG_PROMPT_VERSION,
        },
      },
    );
    return;
  }
  if (c.command === "acceptDialogItem") {
    const item = dialog.items.find((i) => i.key === c.key);
    if (
      !item?.proposal ||
      item.proposal.hash !== c.proposalHash ||
      item.proposal.sourceVersion !== item.sourceVersion
    )
      throw new Error("package_dialog_proposal_outdated");
    if (
      item.proposal.facts.some(
        (f) =>
          !p.workflow.factChanges?.some(
            (s) =>
              s.key === f.key &&
              s.status === "confirmed" &&
              context.facts.some((a) => a.id === s.atomId),
          ),
      )
    )
      throw new Error("package_dialog_confirm_facts_first");
    if (item.proposal.existingFactIds.some((id) => !context.facts.some((f) => f.id === id)))
      throw new Error("package_dialog_proposal_outdated");
    item.acceptedHash = item.proposal.hash;
    item.history = item.history.map((h) =>
      h.sourceVersion === item.sourceVersion
        ? {
            ...h,
            acceptedHash: item.proposal!.hash,
            formulation: item.proposal!.formulation,
            proposalHash: item.proposal!.hash,
          }
        : h,
    );
    dialog.finalizedHash = null;
    const selected = [
      ...new Set([...(p.workflow.selectedFactIds ?? []), ...item.proposal.existingFactIds]),
    ];
    await commit(db, p, c, {
      workflow: { ...p.workflow, dialog, selectedFactIds: selected },
      status: "requires_input",
      phase: 1,
      next_action: "answer_questions",
    });
    return;
  }
  if (c.command === "finishDialog") {
    for (const q of p.workflow.questions ?? []) {
      const item = dialog.items.find((i) => i.target === "question" && i.targetId === q.key);
      if (
        q.required &&
        ((!item && !p.workflow.answers?.some((a) => a.key === q.key)) ||
          (item &&
            ["answered", "estimate", "skipped"].includes(item.disposition) &&
            !item.text.trim()))
      )
        throw new Error("package_required_answer");
    }
    for (const item of dialog.items) {
      const question = p.workflow.questions?.find(
        (q) => item.target === "question" && q.key === item.targetId,
      );
      if (!item.text.trim() && !question?.required) continue;
      if (
        ["unsure", "no_experience", "skipped"].includes(item.disposition) ||
        (item.disposition === "cannot_quantify" && !item.text.trim())
      )
        continue;
      if (
        !item.proposal ||
        item.acceptedHash !== item.proposal.hash ||
        item.proposal.sourceVersion !== item.sourceVersion
      )
        throw new Error("package_dialog_accept_required");
    }
    if (p.workflow.factChanges?.some((f) => f.status === "pending"))
      throw new Error("package_dialog_confirm_facts_first");
    const answers = (p.workflow.questions ?? []).flatMap((q) => {
      const item = dialog.items.find((i) => i.target === "question" && i.targetId === q.key);
      if (!item) return p.workflow.answers?.filter((a) => a.key === q.key) ?? [];
      if (
        item.disposition === "skipped" ||
        (!q.required && !item.text.trim() && ["answered", "estimate"].includes(item.disposition))
      )
        return [];
      return [
        {
          key: q.key,
          text: item.proposal?.formulation ?? item.text,
          disposition: item.disposition,
        },
      ];
    });
    const selected = [
      ...new Set([...(p.workflow.selectedFactIds ?? []), ...(p.workflow.confirmedFactIds ?? [])]),
    ].filter((id) => context.facts.some((f) => f.id === id));
    if (!selected.length) throw new Error("package_no_approved_facts");
    dialog.finalizedHash = digest({ items: dialog.items, selected, answers });
    const workflow = {
      ...p.workflow,
      dialog,
      answers,
      selectedFactIds: selected,
      previousMatching: p.workflow.matching,
      cvDocumentId: null,
      letterDocumentId: null,
      assessment: null,
    };
    await commit(
      db,
      p,
      c,
      {
        workflow,
        status: p.purpose === "general" ? "requires_input" : "running",
        phase: 1,
        next_action: p.purpose === "general" ? "generate_cv" : "wait",
      },
      {
        ...basis,
        context,
        answers,
        selectedFactIds: selected,
        archivedDialog: dialog,
        editorialNotes: dialog.items
          .filter(
            (i) => i.target !== "question" && i.acceptedHash && i.acceptedHash === i.proposal?.hash,
          )
          .map((i) => ({ target: i.target, targetId: i.targetId, text: i.proposal!.formulation })),
      },
      p.purpose === "general" ? null : { step: "matching", input: { next: "dialog_ready" } },
    );
    return;
  }
  throw new Error("package_dialog_command_unknown");
}
