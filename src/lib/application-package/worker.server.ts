import type { PackageDb } from "./storage-types";
import { checkPackageLayout } from "./export.server";
import { randomUUID } from "node:crypto";
import { callModel, isModelRuntimeConfigured } from "../ai-model/model.server";
import {
  buildDialogPrompt,
  parseDialogProposal,
  DIALOG_PROMPT_VERSION,
} from "./dialog-prompt.server";
import { loadApprovedCareerContext } from "../career-facts/approved-context.server";
import type { ModelCallInput, ModelCallResult } from "../ai-model/types";
import {
  PACKAGE_MODEL_POLICIES,
  packageProfileSpec,
  reserveCallUsd,
  actualCallUsd,
  type PackageModelTask,
} from "../../../supabase/functions/_shared/application-package/model-policy";
import {
  PACKAGE_PROMPT_VERSION,
  buildPackagePrompt,
  parsePackageOutput,
  issuesFromChecks,
  type PackageStep,
} from "./domain";
import { basisFor, ownPackage, documentVersions, digest, rpc } from "./service.server";
import {
  claimChecksSchema,
  cvDraftSchema,
  letterDraftSchema,
  matchingSchema,
  questionsSchema,
  factChangesSchema,
  assessmentSchema,
} from "./contract";

type ModelPort = {
  configured: () => Promise<boolean>;
  call: (input: ModelCallInput) => Promise<ModelCallResult>;
};
const realPort: ModelPort = { configured: isModelRuntimeConfigured, call: callModel };
/** Exactly one durable step per invocation. No provider retries outside the budget ledger. */
export async function runPackageStep(
  db: PackageDb,
  scope: { packageId?: string; userId?: string } = {},
  port: ModelPort = realPort,
) {
  const worker = randomUUID();
  const run = await rpc(db, "application_package_claim", {
    p_worker_id: worker,
    p_package_id: scope.packageId ?? null,
    p_user_id: scope.userId ?? null,
  });
  if (!run) return { worked: false };
  const p = await ownPackage(db, run.package_id, run.user_id);
  let cost: number | null = 0;
  let modelStarted = false;
  let validationDiagnostics: unknown = null;
  let modelReceipt: unknown = null;
  const finish = async (
    result: unknown,
    patch: Record<string, unknown>,
    phase: number,
    status: string,
    nextAction: string,
    next: { step: string; input: Record<string, unknown> } | null = null,
    error: string | null = null,
  ) =>
    rpc(
      db,
      run.input_payload.dialogKey
        ? "application_package_finish_dialog"
        : "application_package_finish_run",
      {
        p_run_id: run.id,
        p_worker_id: worker,
        p_fence: run.fence,
        p_result: result,
        p_workflow_patch: patch,
        p_phase: phase,
        p_status: status,
        p_next_action: nextAction,
        p_next: next,
        p_error_code: error,
        p_cost_usd: cost,
      },
    );
  try {
    if (!(await port.configured())) throw new Error("model_not_configured");
    const basis = await basisFor(db, p);
    const dialogItem = run.input_payload.dialogKey
      ? p.workflow.dialog?.items.find(
          (i) =>
            i.key === run.input_payload.dialogKey &&
            i.sourceVersion === run.input_payload.sourceVersion,
        )
      : null;
    if (run.input_payload.dialogKey && !dialogItem) throw new Error("superseded");
    if (dialogItem) {
      basis.context = await loadApprovedCareerContext(db, p.user_id);
      if (run.input_payload.contextHash && digest(basis.context) !== run.input_payload.contextHash)
        throw new Error("superseded");
    }
    const doc = run.input_payload.documentId
      ? (await documentVersions(db, p)).find(
          (d) =>
            d.documentId === run.input_payload.documentId &&
            d.contentHash === run.input_payload.contentHash &&
            d.revision === run.revision,
        )
      : null;
    if (["claim_review", "assessment", "rewrite"].includes(run.step) && !doc)
      throw new Error("package_document_version_conflict");
    const step = (run.step === "rewrite" ? doc!.kind : run.step) as PackageStep;
    const { data: artifact } = doc
      ? await db
          .from("application_package_artifacts")
          .select("metadata")
          .eq("package_id", p.id)
          .eq("user_id", p.user_id)
          .eq("document_id", doc.documentId)
          .single()
      : { data: null };
    if (
      run.step === "claim_review" &&
      doc &&
      (artifact?.metadata?.repairCount ?? 0) < 1 &&
      artifact?.metadata?.layoutVerified &&
      artifact.metadata.layoutPages > (doc.kind === "cv" ? 2 : 1) &&
      doc.blocks.some((block) => !block.locked)
    ) {
      const layout = await checkPackageLayout(basis.intake, doc.blocks, doc.kind);
      if (layout.layoutIssues.some((issue) => issue.code === "layout_too_long")) {
        // No claim has been checked or approved here. Shorten once, then run
        // the full claim check against the replacement document and its hash.
        await finish({ layoutPreflight: layout }, {}, p.phase, "running", "wait", {
          step: "rewrite",
          input: {
            documentId: doc.documentId,
            contentHash: doc.contentHash,
            issues: layout.layoutIssues,
          },
        });
        return { worked: true, step: run.step, status: "completed", layoutPreflight: true };
      }
    }
    if (run.step === "rewrite") {
      basis.reviewFeedback = run.input_payload.issues;
      basis.lockedBlocks = doc!.blocks.filter((b) => b.locked);
    }
    if (step === "letter") {
      // Initial letters do not inherit CV locks; rewrites retain their own locks.
      if (run.step !== "rewrite") basis.lockedBlocks = [];
      const cv = (await documentVersions(db, p)).find(
        (d) =>
          d.documentId === (run.input_payload.cvDocumentId ?? p.workflow.cvDocumentId) &&
          d.approved &&
          d.revision === run.revision,
      );
      if (!cv) throw new Error("package_document_version_conflict");
      basis.approvedCvBlocks = cv.blocks;
    }
    const prompt = dialogItem
      ? buildDialogPrompt(dialogItem, basis)
      : buildPackagePrompt(step, basis, doc?.blocks);
    const task: PackageModelTask = dialogItem
      ? "answer_refinement"
      : run.step === "rewrite"
        ? "rewrite"
        : step === "fact_changes"
          ? "questions"
          : step;
    const spec = packageProfileSpec(task);
    const raw = await rpc(db, "internal_ai_get_active_profile", { p_task_key: spec.task_key });
    if (
      !raw ||
      raw.model_id !== spec.model_id ||
      raw.max_tokens !== spec.max_tokens ||
      digest(raw.request_options) !== digest(spec.request_options) ||
      digest(raw.capabilities) !== digest(spec.capabilities)
    )
      throw new Error("model_profile_policy_mismatch");
    const profile = {
      profileId: raw.profile_id,
      taskKey: raw.task_key,
      modelId: raw.model_id,
      promptVersion:
        raw.prompt_version +
        "+package" +
        PACKAGE_PROMPT_VERSION +
        (dialogItem ? "+dialog" + DIALOG_PROMPT_VERSION : ""),
      maxTokens: raw.max_tokens,
      requestOptions: raw.request_options,
      capabilities: raw.capabilities,
    };
    const amount = reserveCallUsd(task, Buffer.byteLength(prompt.system + prompt.data, "utf8"));
    const reserved = await rpc(db, "application_package_reserve", {
      p_run_id: run.id,
      p_worker_id: worker,
      p_fence: run.fence,
      p_amount: amount,
      p_profile_snapshot: profile,
    });
    if (reserved.status !== "reserved") throw new Error(reserved.status);
    cost = null;
    modelStarted = true;
    const response = await port.call({
      profile,
      system: prompt.system,
      messages: [{ role: "user", content: `DATA:\n${prompt.data}` }],
      correlationId: run.id,
      maxRetries: 0,
      timeoutMs: 120000,
    });
    if (!response.ok)
      throw new Error(response.errorCode === "timeout" ? "model_timeout" : "model_provider_error");
    const u = response.usage;
    if (u.inputTokens !== null && u.outputTokens !== null)
      cost = actualCallUsd(
        task,
        u.inputTokens + (u.cacheReadTokens ?? 0) + (u.cacheWriteTokens ?? 0),
        u.outputTokens,
      );
    modelReceipt = {
      requestId: response.requestId,
      modelId: response.modelId,
      usage: response.usage,
      stopReason: response.stopReason,
      durationMs: response.durationMs,
    };
    if (response.stopReason === "max_tokens") throw new Error("model_output_limit");
    if (response.stopReason !== "end_turn") throw new Error("model_response_incomplete");
    let parsed: unknown;
    try {
      parsed = dialogItem
        ? parseDialogProposal(
            response.text,
            dialogItem,
            basis.context,
            run.id,
            basis.questions?.find(
              (q) => dialogItem.target === "question" && q.key === dialogItem.targetId,
            )?.kind,
          )
        : parsePackageOutput(step, response.text, basis, doc?.blocks);
    } catch (error) {
      validationDiagnostics =
        error && typeof error === "object" && "issues" in error
          ? (error as { issues: Array<{ path: unknown; code: string }> }).issues.map((i) => ({
              path: i.path,
              code: i.code,
            }))
          : error instanceof Error
            ? { code: error.message }
            : null;
      throw new Error("invalid_model_output");
    }
    const receipt = {
      requestId: response.requestId,
      modelId: response.modelId,
      usage: response.usage,
      stopReason: response.stopReason,
      durationMs: response.durationMs,
      promptHash: digest(prompt),
      outputHash: digest(parsed),
    };
    if (dialogItem) {
      await finish(
        { modelReceipt: receipt, proposal: parsed, contextHash: digest(basis.context) },
        {},
        1,
        "requires_input",
        "answer_questions",
      );
    } else if (step === "ad_analysis")
      await finish({ modelReceipt: receipt }, { analysis: parsed }, 1, "running", "wait", {
        step: "matching",
        input: {},
      });
    else if (step === "matching") {
      const matching = matchingSchema.parse(parsed);
      await finish(
        { modelReceipt: receipt },
        {
          matching,
          dialogMatchingHash:
            run.input_payload.next === "dialog_ready"
              ? p.workflow.dialog?.finalizedHash
              : (p.workflow.dialogMatchingHash ?? null),
          research: {
            status: "limited",
            summary:
              "Vurderingen bruker annonsen og opplysninger du har gitt. Oppdatert ekstern selskapsresearch er ikke innhentet.",
            facts: [],
            assessments: [],
            sources: [],
          },
        },
        run.input_payload.next === "cv" ? 2 : 1,
        run.input_payload.next === "dialog_ready" ? "requires_input" : "running",
        run.input_payload.next === "dialog_ready" ? "generate_cv" : "wait",
        run.input_payload.next === "dialog_ready"
          ? null
          : { step: run.input_payload.next === "cv" ? "cv" : "questions", input: {} },
      );
    } else if (step === "questions")
      await finish(
        { modelReceipt: receipt },
        { questions: questionsSchema.parse(parsed).questions },
        1,
        "requires_input",
        "answer_questions",
      );
    else if (step === "fact_changes") {
      const facts = factChangesSchema.parse(parsed).factChanges;
      const factKeys = new Map(
        facts.map((f, index) => [f.key, `v${run.revision}_${run.id.slice(0, 8)}_${index}`]),
      );
      const changes = facts.map((f) => ({
        ...f,
        key: factKeys.get(f.key)!,
        parentFactKey: f.parentFactKey ? factKeys.get(f.parentFactKey)! : null,
        status: "pending",
      }));
      await finish(
        { modelReceipt: receipt },
        { factChanges: changes },
        1,
        "requires_input",
        changes.length ? "confirm_facts" : "generate_cv",
      );
    } else if (step === "cv" || step === "letter") {
      const blocks = (step === "cv" ? cvDraftSchema.parse(parsed) : letterDraftSchema.parse(parsed))
        .blocks;
      const contentNonce = run.id;
      const hash = digest({
        revision: run.revision,
        kind: step,
        blocks,
        intake: basis.intake,
        contentNonce,
      });
      await rpc(db, "application_package_store_document", {
        p_package_id: p.id,
        p_user_id: p.user_id,
        p_expected_version: p.version,
        p_kind: step,
        p_hash: hash,
        p_blocks: blocks,
        p_metadata: {
          contentNonce,
          ...(await checkPackageLayout(basis.intake, blocks, step)),
          repairCount: run.step === "rewrite" ? 1 : 0,
          repairedFrom: run.step === "rewrite" ? doc!.documentId : null,
          modelReceipt: receipt,
          cvDocumentId:
            step === "letter" ? (run.input_payload.cvDocumentId ?? p.workflow.cvDocumentId) : null,
          mainThread: step === "letter" ? letterDraftSchema.parse(parsed).mainThread : null,
        },
        p_run_id: run.id,
        p_worker_id: worker,
        p_fence: run.fence,
        p_cost_usd: cost,
      });
    } else if (step === "claim_review" && doc) {
      const checks = claimChecksSchema.parse(parsed);
      const layout = await checkPackageLayout(basis.intake, doc.blocks, doc.kind);
      const repairAllowed =
        issuesFromChecks(checks, doc.blocks).length > 0 &&
        !layout.layoutIssues.length &&
        (artifact?.metadata?.repairCount ?? 0) < 1 &&
        !doc.blocks.some(
          (b) =>
            b.locked && checks.claims.some((c) => c.blockId === b.id && c.verdict !== "supported"),
        );
      await rpc(db, "application_package_store_review", {
        p_run_id: run.id,
        p_worker_id: worker,
        p_fence: run.fence,
        p_document_id: doc.documentId,
        p_hash: doc.contentHash,
        p_review: {
          claims: checks.claims,
          ...layout,
          repairAllowed,
          issues: [...issuesFromChecks(checks, doc.blocks), ...layout.layoutIssues],
          assessed: false,
          modelReceipt: receipt,
        },
        p_cost_usd: cost,
      });
    } else if (step === "assessment" && doc) {
      await rpc(db, "application_package_store_review", {
        p_run_id: run.id,
        p_worker_id: worker,
        p_fence: run.fence,
        p_document_id: doc.documentId,
        p_hash: doc.contentHash,
        p_review: {
          assessment: assessmentSchema.parse(parsed),
          assessed: true,
          modelReceipt: receipt,
        },
        p_cost_usd: cost,
      });
    } else throw new Error("unsupported_package_step");
    return { worked: true, step, status: "completed" };
  } catch (error) {
    const safe = new Set([
      "model_not_configured",
      "model_profile_policy_mismatch",
      "model_response_incomplete",
      "model_output_limit",
      "invalid_model_output",
      "model_timeout",
      "model_provider_error",
      "budget_exceeded",
      "stale_lease",
      "superseded",
      "package_document_version_conflict",
    ]);
    const code =
      error instanceof Error && safe.has(error.message) ? error.message : "package_step_failed";
    if (!modelStarted) cost = 0;
    await finish(
      { validationDiagnostics, modelReceipt },
      {},
      p.phase,
      "failed",
      "review_error",
      null,
      code,
    );
    return { worked: true, step: run.step, status: "failed", code };
  }
}
