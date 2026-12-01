import type {
  PackageDb,
  PackageRow,
  ArtifactRow,
  StoredBlock,
  RunStatusRow,
  StoredFactChange,
} from "./storage-types";
import { randomUUID } from "node:crypto";
import {
  PACKAGE_CONTRACT_VERSION,
  packageCommandSchema,
  factChangeSchema,
  type PackageCommand,
  type ApplicationPackageView,
  type PackageDocumentVersion,
  type PackageBlock,
  type PackageIntake,
} from "./contract";
import { checkPackageLayout, rendererConfigured } from "./export.server";
import { loadApprovedCareerContext } from "../career-facts/approved-context.server";
import { validateAnswers, type PackageBasis } from "./domain";
import { suggestedDocumentIntake } from "./document-language";

export { digest } from "./hash.server";
import { digest } from "./hash.server";
export async function rpc(db: PackageDb, name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error)
    throw new Error(
      error.message?.match(/package_[a-z_]+|fact_[a-z_]+|stale_lease/)?.[0] ??
        "package_storage_error",
    );
  return data;
}
export async function ownPackage(db: PackageDb, id: string, userId: string) {
  const { data, error } = await db
    .from("application_packages")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single<PackageRow>();
  if (error || !data) throw new Error("package_not_found");
  return data;
}
export async function basisFor(db: PackageDb, p: PackageRow): Promise<PackageBasis> {
  const { data, error } = await db
    .from("application_package_revisions")
    .select("snapshot")
    .eq("package_id", p.id)
    .eq("user_id", p.user_id)
    .eq("revision", p.current_revision)
    .single();
  if (error || !data) throw new Error("package_basis_not_found");
  return {
    ...data.snapshot,
    intake:
      p.intake && p.phase <= 1 && !p.workflow.cvDocumentId
        ? suggestedDocumentIntake(p.intake)
        : (p.intake ?? data.snapshot.intake),
    selectedFactIds: p.workflow.selectedFactIds ?? data.snapshot.selectedFactIds,
    analysis: p.workflow.analysis,
    matching: p.workflow.matching,
    questions: [
      ...(p.workflow.questions ?? []),
      ...(p.workflow.dialog?.items
        .filter((i) => i.target === "requirement")
        .map((i) => ({
          key: i.key,
          kind: "unregistered_experience" as const,
          text: "Brukerens innspill til kravet",
          why: "",
          required: false,
          factIds: [],
          requirementIds: [i.targetId],
        })) ?? []),
    ],
    answers: [
      ...(p.workflow.answers ?? []),
      ...(p.workflow.dialog?.items
        .filter(
          (i) => i.target === "requirement" && ["no_experience", "unsure"].includes(i.disposition),
        )
        .map((i) => ({
          key: i.key,
          text: i.text,
          disposition: i.disposition as "no_experience" | "unsure",
        })) ?? []),
    ],
  };
}
export async function documentVersions(
  db: PackageDb,
  p: PackageRow,
): Promise<PackageDocumentVersion[]> {
  const { data: artifacts, error } = await db
    .from("application_package_artifacts")
    .select("*")
    .eq("package_id", p.id)
    .eq("user_id", p.user_id)
    .in("kind", ["cv", "letter"])
    .order("created_at");
  if (error) throw new Error("package_documents_read_failed");
  return await Promise.all(
    ((artifacts ?? []) as ArtifactRow[])
      .filter((a) => a.document_id)
      .map(async (a) => {
        const { data: doc, error: de } = await db
          .from("documents")
          .select("id,deleted_at")
          .eq("id", a.document_id)
          .eq("user_id", p.user_id)
          .single();
        if (de) throw new Error("package_document_read_failed");
        if (doc.deleted_at) return null;
        const { data: blocks, error: be } = await db
          .from("cv_document_blocks")
          .select("*", { count: "exact" })
          .eq("document_id", a.document_id)
          .eq("user_id", p.user_id)
          .order("ordinal");
        if (be || !blocks?.length || blocks.length > 45)
          throw new Error("package_blocks_read_failed");
        return {
          documentId: a.document_id,
          version: a.metadata.version,
          kind: a.kind,
          revision: a.revision,
          contentHash: a.content_hash,
          blocks: (blocks as StoredBlock[]).map((b) => ({
            id: b.block_id,
            section: b.section,
            text: b.text,
            factIds: b.supporting_atom_ids,
            requirementIds: b.package_requirement_ids,
            locked: b.user_locked,
          })),
          issues: a.metadata.issues ?? [
            { code: "review_required", message: "Dokumentet må kontrolleres.", blocking: true },
          ],
          approved: !!a.approved_at,
          assessed: a.metadata.assessed === true,
          assessment: a.metadata.assessment ?? null,
          createdAt: a.created_at,
        };
      }),
  ).then((rows) => rows.filter((v): v is PackageDocumentVersion => !!v));
}
const ACTIONS: Record<string, string> = {
  save_intake: "Legg inn annonsen og bekreft grunnlaget.",
  wait: "Arbeidet pågår. Du kan komme tilbake senere.",
  answer_questions: "Velg relevante fakta og besvar spørsmålene.",
  confirm_facts: "Bekreft eller utelat de nye opplysningene.",
  generate_cv: "Lag CV-utkast fra det godkjente grunnlaget.",
  review_claims: "Kontroller dokumentets påstander.",
  get_assessment: "Be om en uavhengig vurdering før godkjenning.",
  approve_document: "Les gjennom og godkjenn denne dokumentversjonen.",
  choose_letter: "Last ned CV-en eller fortsett med søknadsbrev.",
  export: "Dokumentet er godkjent og kan lastes ned.",
  review_error: "Se feilen og velg om du vil prøve igjen.",
};
const STEP_LABELS: Record<string, string> = {
  ad_analysis: "Analyserer annonsen",
  matching: "Matcher godkjente fakta",
  questions: "Forbereder spørsmål",
  fact_changes: "Konkretiserer svarene",
  cv: "Skriver CV",
  letter: "Skriver søknadsbrev",
  claim_review: "Kvalitetssikrer utkastet",
  assessment: "Vurderer dokumentet",
  rewrite: "Retter utkastet",
};
export async function packageView(db: PackageDb, p: PackageRow): Promise<ApplicationPackageView> {
  const versions = await documentVersions(db, p);
  const w = p.workflow;
  const { data: runs, error } = await db
    .from("application_package_runs")
    .select("id,step,status,error_code,attempt")
    .eq("package_id", p.id)
    .eq("user_id", p.user_id)
    .eq("revision", p.current_revision)
    .order("created_at", { ascending: false });
  if (error) throw new Error("package_runs_read_failed");
  const active = (runs as RunStatusRow[])?.find((r) => ["queued", "running"].includes(r.status));
  const failed = !active && runs?.[0]?.status === "failed" ? runs[0] : null;
  const shownRun = active || failed;
  let basis: PackageBasis | null = null;
  if (p.current_revision > 0) basis = await basisFor(db, p);
  if (basis && w.dialog) basis.context = await loadApprovedCareerContext(db, p.user_id);
  return {
    dialog: w.dialog,
    contractVersion: PACKAGE_CONTRACT_VERSION,
    id: p.id,
    applicationId: p.application_id,
    purpose: p.purpose,
    revision: p.current_revision,
    version: p.version,
    phase: p.phase,
    status: p.status,
    nextAction:
      (p.purpose === "general" && p.next_action === "save_intake"
        ? "Beskriv retningen din og bekreft grunnlaget."
        : p.purpose === "general" && p.next_action === "choose_letter"
          ? "CV-en er godkjent og kan lastes ned."
          : ACTIONS[p.next_action]) ?? "Gå gjennom neste steg.",
    savedAt: p.updated_at,
    intake:
      p.intake && p.phase <= 1 && !w.cvDocumentId ? suggestedDocumentIntake(p.intake) : p.intake,
    analysis: w.analysis ?? null,
    matching: w.matching ?? null,
    previousMatching: w.previousMatching ?? null,
    research: w.research ?? null,
    questions: w.questions ?? [],
    answers: w.answers ?? [],
    factChanges: w.factChanges ?? [],
    facts: (basis?.context.facts ?? []).map((f) => ({
      id: f.id,
      type: f.type,
      content: f.content,
      documentation: f.documentation,
      roleId: f.roleId,
    })),
    selectedFactIds: w.selectedFactIds ?? basis?.selectedFactIds ?? [],
    cv: versions.find((v) => v.documentId === w.cvDocumentId) ?? null,
    letter: versions.find((v) => v.documentId === w.letterDocumentId) ?? null,
    assessment: w.assessment ?? null,
    versions,
    capabilities: { docx: rendererConfigured(), pdf: false, photo: false },
    activeRun: shownRun
      ? { id: shownRun.id, step: STEP_LABELS[shownRun.step] ?? "Arbeider", status: shownRun.status }
      : null,
    error: failed
      ? {
          code: failed.error_code ?? "package_failed",
          message: errorMessage(failed.error_code),
          retryable: failed.attempt < 2,
        }
      : null,
  };
}
export function errorMessage(code: string) {
  return (
    (
      {
        budget_exceeded: "Kostnadsgrensen for pakken er nådd. Grunnlaget og dokumentene er bevart.",
        model_not_configured: "AI er ikke konfigurert i dette miljøet.",
        invalid_model_output:
          "AI-forslaget kunne ikke godkjennes av kontrollen. Lagrede opplysninger er bevart.",
        model_response_incomplete: "AI-svaret ble avbrutt før det var ferdig.",
        model_output_limit:
          "AI-svaret nådde lengdegrensen før det var ferdig. Grunnlaget ditt er bevart.",
        attempts_exhausted: "Steget har nådd grensen på to forsøk.",
      } as Record<string, string>
    )[code] ?? "Steget ble ikke fullført. Lagrede opplysninger er bevart."
  );
}
export async function commit(
  db: PackageDb,
  p: PackageRow,
  c: PackageCommand,
  patch: Record<string, unknown>,
  snapshot: PackageBasis | null = null,
  enqueue: { step: string; input: Record<string, unknown> } | null = null,
) {
  const key = digest(c);
  const frozen = snapshot
    ? { ...snapshot, archivedDialog: snapshot.archivedDialog ?? p.workflow.dialog ?? null }
    : null;
  return rpc(db, "application_package_apply_command", {
    p_package_id: p.id,
    p_user_id: p.user_id,
    p_expected_version: "expectedVersion" in c ? c.expectedVersion : p.version,
    p_operation_key: key,
    p_payload_hash: key,
    p_patch: patch,
    p_snapshot: frozen,
    p_snapshot_hash: frozen ? digest(frozen) : null,
    p_enqueue: enqueue,
  });
}
function currentDocument(
  versions: PackageDocumentVersion[],
  c: { documentId: string; contentHash: string },
  p: PackageRow,
  allowHistorical = false,
) {
  const d = versions.find((d) => d.documentId === c.documentId && d.contentHash === c.contentHash);
  if (
    !d ||
    (!allowHistorical &&
      (d.revision !== p.current_revision ||
        (d.kind === "cv" ? p.workflow.cvDocumentId : p.workflow.letterDocumentId) !== d.documentId))
  )
    throw new Error("package_document_version_conflict");
  return d;
}
export async function executePackageCommand(db: PackageDb, userId: string, input: unknown) {
  const c = packageCommandSchema.parse(input);
  if (c.command === "createOrResumeGeneralPackage")
    return packageView(
      db,
      await rpc(db, "application_package_create_general", { p_user_id: userId }),
    );
  if (c.command === "createOrResumePackage")
    return packageView(
      db,
      await rpc(db, "application_package_create", {
        p_user_id: userId,
        p_application_id: c.applicationId,
      }),
    );
  let p = await ownPackage(db, c.packageId, userId);
  if (c.command === "getPackage") return packageView(db, p);
  if ("expectedVersion" in c && c.expectedVersion !== p.version) {
    // Exact repeated commands have a receipt; changed/stale commands must never overwrite.
    const key = digest(c);
    const { data } = await db
      .from("application_package_commands")
      .select("payload_hash")
      .eq("package_id", p.id)
      .eq("user_id", userId)
      .eq("operation_key", key)
      .maybeSingle();
    if (data?.payload_hash === key) return packageView(db, p);
    throw new Error("package_version_conflict");
  }
  if (
    c.command === "saveDialogItem" ||
    c.command === "proposeDialogItem" ||
    c.command === "acceptDialogItem" ||
    c.command === "saveDialogSelection" ||
    c.command === "finishDialog"
  ) {
    const { executeDialogCommand } = await import("./dialog.server");
    await executeDialogCommand(db, p, c);
    return packageView(db, await ownPackage(db, p.id, userId));
  }
  if (c.command === "setDocumentLanguage") {
    if (!p.intake) throw new Error("package_intake_required");
    if (
      p.status === "running" ||
      p.phase > 1 ||
      p.workflow.cvDocumentId ||
      p.workflow.letterDocumentId
    )
      throw new Error("package_language_change_requires_new_documents");
    if (c.language !== p.intake.language || p.intake.languageSource !== "user")
      await commit(db, p, c, {
        intake: { ...p.intake, language: c.language, languageSource: "user" },
      });
  } else if (c.command === "saveIntake" || c.command === "startAnalysis") {
    const suppliedIntake = c.command === "saveIntake" ? c.intake : p.intake;
    const intake = suppliedIntake ? suggestedDocumentIntake(suppliedIntake) : null;
    if (!intake) throw new Error("package_intake_required");
    if (intake.purpose !== p.purpose) throw new Error("package_purpose_mismatch");
    if (intake.photoDocumentId) throw new Error("package_photo_not_available");
    const context = await loadApprovedCareerContext(db, userId);
    const priorCv =
      p.current_revision > 0
        ? (await documentVersions(db, p)).find((d) => d.documentId === p.workflow.cvDocumentId)
        : null;
    const snapshot = {
      intake,
      context,
      selectedFactIds: context.facts.map((f) => f.id),
      lockedBlocks: priorCv?.blocks.filter((b) => b.locked) ?? [],
    };
    const start = c.command === "startAnalysis" || c.startAnalysis;
    await commit(
      db,
      p,
      c,
      {
        intake,
        workflow: { selectedFactIds: snapshot.selectedFactIds },
        phase: 0,
        status: start ? "running" : "draft",
        next_action: start ? "wait" : "save_intake",
      },
      snapshot,
      start ? { step: p.purpose === "general" ? "questions" : "ad_analysis", input: {} } : null,
    );
  } else if (c.command === "submitAnswers") {
    if (p.workflow.dialog?.items.length) throw new Error("package_dialog_use_cards");
    const basis = await basisFor(db, p);
    validateAnswers(basis, c.answers, c.selectedFactIds);
    if (!p.workflow.questions) throw new Error("package_questions_required");
    const answerSelectionHash = (answers: typeof c.answers, selected: string[]) =>
      digest({
        answers: [...answers].sort((a, b) => a.key.localeCompare(b.key)),
        selected: [...selected].sort(),
      });
    if (
      p.workflow.answers &&
      answerSelectionHash(c.answers, c.selectedFactIds) ===
        answerSelectionHash(p.workflow.answers, p.workflow.selectedFactIds ?? [])
    )
      return packageView(db, p);
    const priorCv = (await documentVersions(db, p)).find(
      (d) => d.documentId === p.workflow.cvDocumentId,
    );
    const snapshot = {
      ...basis,
      context: await loadApprovedCareerContext(db, userId),
      answers: c.answers,
      selectedFactIds: c.selectedFactIds,
      lockedBlocks: priorCv?.blocks.filter((b) => b.locked) ?? basis.lockedBlocks ?? [],
    };
    await commit(
      db,
      p,
      c,
      {
        workflow: {
          ...p.workflow,
          answers: c.answers,
          selectedFactIds: c.selectedFactIds,
          factChanges: [],
          cvDocumentId: null,
          letterDocumentId: null,
          assessment: null,
        },
        status: "running",
        phase: 1,
        next_action: "wait",
      },
      snapshot,
      { step: "fact_changes", input: {} },
    );
  } else if (c.command === "confirmFactChanges") {
    const basis = await basisFor(db, p);
    const changes = c.changes.map((change) => {
      const original = p.workflow.factChanges?.find(
        (f) => f.key === change.key && f.status === "pending",
      );
      if (!original) throw new Error("fact_change_not_pending");
      const fact = factChangeSchema.parse(change.edited ?? originalToFact(original));
      if (
        fact.key !== original.key ||
        fact.answerKey !== original.answerKey ||
        fact.sourceQuote !== original.sourceQuote ||
        (fact.replacesFactId ?? null) !== (original.replacesFactId ?? null)
      )
        throw new Error("fact_source_cannot_change");
      // Edits are explicit user input; source quote stays bound to original answer.
      if (fact.parentId && !basis.context.facts.some((f) => f.id === fact.parentId))
        throw new Error("fact_parent_not_owned");
      return { key: change.key, confirm: change.confirm, fact, fact_hash: digest(fact) };
    });
    const key = digest(c);
    await rpc(db, "application_package_confirm_facts", {
      p_package_id: p.id,
      p_user_id: userId,
      p_expected_version: c.expectedVersion,
      p_operation_key: key,
      p_payload_hash: key,
      p_changes: changes,
    });
  } else if (c.command === "generateCv") {
    if (
      p.workflow.dialog &&
      (!p.workflow.dialog.finalizedHash ||
        (p.purpose !== "general" &&
          p.workflow.dialogMatchingHash !== p.workflow.dialog.finalizedHash))
    )
      throw new Error("package_dialog_finish_required");
    if (
      (p.purpose !== "general" && !p.workflow.analysis) ||
      !p.workflow.answers ||
      p.workflow.factChanges?.some((f) => f.status === "pending")
    )
      throw new Error("package_answers_not_ready");
    const context = await loadApprovedCareerContext(db, userId);
    const selected = [
      ...new Set<string>([
        ...(p.workflow.selectedFactIds ?? []),
        ...(p.workflow.confirmedFactIds ?? []),
      ]),
    ].filter((id) => context.facts.some((f) => f.id === id));
    if (!selected.length) throw new Error("package_no_approved_facts");
    const previous = (await documentVersions(db, p)).find(
      (d) => d.documentId === p.workflow.cvDocumentId,
    );
    const frozen = await basisFor(db, p);
    const basis = {
      ...frozen,
      context,
      selectedFactIds: selected,
      lockedBlocks: previous?.blocks.filter((b) => b.locked) ?? frozen.lockedBlocks ?? [],
    };
    await commit(
      db,
      p,
      c,
      {
        intake: basis.intake,
        workflow: {
          ...p.workflow,
          selectedFactIds: selected,
          assessment: null,
          cvDocumentId: null,
          letterDocumentId: null,
        },
        status: "running",
        phase: 2,
        next_action: "wait",
      },
      basis,
      {
        step: p.purpose === "general" || p.workflow.dialog?.finalizedHash ? "cv" : "matching",
        input: { next: "cv" },
      },
    );
  } else if (c.command === "generateLetter") {
    if (p.purpose === "general") throw new Error("package_job_required_for_letter");
    const cv = (await documentVersions(db, p)).find(
      (d) => d.documentId === p.workflow.cvDocumentId && d.revision === p.current_revision,
    );
    if (!cv?.approved) throw new Error("package_approved_cv_required");
    await commit(db, p, c, { status: "running", phase: 4, next_action: "wait" }, null, {
      step: "letter",
      input: { cvDocumentId: cv.documentId },
    });
  } else if (c.command === "finishCvOnly") {
    const cv = (await documentVersions(db, p)).find(
      (d) => d.documentId === p.workflow.cvDocumentId && d.revision === p.current_revision,
    );
    if (!cv?.approved) throw new Error("package_approved_cv_required");
    await commit(db, p, c, { status: "completed", next_action: "export" });
  } else if (c.command === "retryRun") {
    await rpc(db, "application_package_retry", {
      p_package_id: p.id,
      p_user_id: userId,
      p_run_id: c.runId,
    });
  } else {
    const doc = currentDocument(await documentVersions(db, p), c, p, c.command === "requestExport");
    if (c.command === "updateBlock") {
      if (!p.intake) throw new Error("package_intake_required");
      if (!doc.blocks.some((b) => b.id === c.block.id)) throw new Error("package_block_not_found");
      const basis = await basisFor(db, p);
      if (
        c.block.factIds.some((id) => !basis.selectedFactIds.includes(id)) ||
        c.block.requirementIds.some((id) => !basis.analysis?.requirements.some((r) => r.id === id))
      )
        throw new Error("unknown_evidence_reference");
      const blocks = doc.blocks.map((b) => (b.id === c.block.id ? c.block : b));
      const contentNonce = randomUUID();
      const hash = digest({
        revision: p.current_revision,
        kind: doc.kind,
        blocks,
        intake: p.intake,
        contentNonce,
      });
      await rpc(db, "application_package_store_document", {
        p_package_id: p.id,
        p_user_id: userId,
        p_expected_version: p.version,
        p_kind: doc.kind,
        p_hash: hash,
        p_blocks: blocks,
        p_metadata: {
          contentNonce,
          editedFrom: doc.documentId,
          ...(await checkPackageLayout(p.intake, blocks, doc.kind)),
        },
        p_run_id: null,
        p_worker_id: null,
        p_fence: null,
        p_cost_usd: null,
      });
    } else if (c.command === "reviewClaims" || c.command === "getAssessment") {
      if (c.command === "getAssessment" && doc.issues.some((i) => i.blocking))
        throw new Error("package_claim_review_required");
      await commit(db, p, c, { status: "running", next_action: "wait" }, null, {
        step: c.command === "reviewClaims" ? "claim_review" : "assessment",
        input: { documentId: doc.documentId, contentHash: doc.contentHash },
      });
    } else if (c.command === "approveDocumentVersion") {
      await rpc(db, "application_package_approve_document", {
        p_package_id: p.id,
        p_user_id: userId,
        p_document_id: doc.documentId,
        p_hash: doc.contentHash,
        p_revision: c.revision,
      });
    } else if (c.command === "requestExport") {
      if (!doc.approved) throw new Error("package_document_approval_required");
      if (!c.withoutPhoto) throw new Error("package_photo_not_available");
      const { exportPackageDocx } = await import("./export.server");
      return { export: await exportPackageDocx(db, p, doc) };
    }
  }
  p = await ownPackage(db, p.id, userId);
  return packageView(db, p);
}
function originalToFact(f: StoredFactChange) {
  const { status, atomId, ...fact } = f;
  return fact;
}
