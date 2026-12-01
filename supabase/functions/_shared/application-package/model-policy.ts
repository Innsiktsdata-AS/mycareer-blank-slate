// Versioned task policy. Existing general-CV/letter task profiles are untouched.
export const PACKAGE_MODEL_POLICY_VERSION = "2026-11-24.2";
export const PACKAGE_BUDGET_USD = 2;
export const PACKAGE_MAX_MODEL_CALLS = 32;
export const PACKAGE_MAX_ATTEMPTS_PER_STEP = 2;

export type PackageModelTask =
  | "answer_refinement"
  | "ad_analysis"
  | "matching"
  | "questions"
  | "company_research"
  | "cv"
  | "claim_review"
  | "assessment"
  | "letter"
  | "rewrite";

type Policy = {
  taskKey: string;
  modelId: string;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  maxWebSearches: number;
};

// Price source: platform.claude.com/docs/en/about-claude/pricing, checked 23 Nov 2026.
// Haiku reserves at the higher (>100k input) tier; settlement uses actual tier.
const fast = { modelId: "claude-haiku-5-5", inputUsdPerMillion: 0.5, outputUsdPerMillion: 2.5 };
const balanced = { modelId: "claude-sonnet-5-5", inputUsdPerMillion: 2, outputUsdPerMillion: 10 };
const critical = { modelId: "claude-opus-5-5", inputUsdPerMillion: 4, outputUsdPerMillion: 20 };

export const PACKAGE_MODEL_POLICIES: Record<PackageModelTask, Policy> = {
  answer_refinement: {
    ...fast,
    taskKey: "application_package_answer_refinement",
    maxTokens: 8000,
    effort: "low",
    maxWebSearches: 0,
  },
  ad_analysis: {
    ...fast,
    taskKey: "application_package_ad_analysis",
    maxTokens: 8000,
    effort: "low",
    maxWebSearches: 0,
  },
  matching: {
    ...balanced,
    taskKey: "application_package_matching",
    maxTokens: 6000,
    effort: "medium",
    maxWebSearches: 0,
  },
  questions: {
    ...balanced,
    taskKey: "application_package_questions",
    maxTokens: 4000,
    effort: "medium",
    maxWebSearches: 0,
  },
  company_research: {
    ...fast,
    taskKey: "application_package_company_research",
    maxTokens: 5000,
    effort: "medium",
    maxWebSearches: 0,
  },
  cv: {
    ...balanced,
    taskKey: "application_package_cv",
    maxTokens: 14000,
    effort: "high",
    maxWebSearches: 0,
  },
  claim_review: {
    ...balanced,
    taskKey: "application_package_claim_review",
    maxTokens: 12000,
    effort: "medium",
    maxWebSearches: 0,
  },
  assessment: {
    ...critical,
    taskKey: "application_package_assessment",
    maxTokens: 6000,
    effort: "medium",
    maxWebSearches: 0,
  },
  letter: {
    ...balanced,
    taskKey: "application_package_letter",
    maxTokens: 5000,
    effort: "medium",
    maxWebSearches: 0,
  },
  rewrite: {
    ...balanced,
    taskKey: "application_package_rewrite",
    maxTokens: 8000,
    effort: "low",
    maxWebSearches: 0,
  },
};

export function packageProfileSpec(task: PackageModelTask) {
  const policy = PACKAGE_MODEL_POLICIES[task];
  const version = ["claim_review", "rewrite"].includes(task) ? 2 : 1;
  return {
    profile_key: `${policy.taskKey}_v${version}`,
    task_key: policy.taskKey,
    model_id: policy.modelId,
    prompt_version: version === 2 ? "1.1.0" : "1.0.0",
    max_tokens: policy.maxTokens,
    request_options: {
      thinking: {
        type: ["ad_analysis", "answer_refinement"].includes(task) ? "disabled" : "adaptive",
      },
      output_config: { effort: policy.effort },
      ...(policy.maxWebSearches
        ? {
            tools: [
              { type: "web_search_20250305", name: "web_search", max_uses: policy.maxWebSearches },
            ],
          }
        : {}),
    },
    capabilities: {
      supportsTemperature: false,
      supportsTopP: false,
      supportsTopK: false,
      supportsThinking: true,
      supportsPrefill: false,
    },
    cost_tier: task === "ad_analysis" ? "cheap" : task === "assessment" ? "expensive" : "standard",
  };
}

/** Conservative reservation; no token approximation may understate the allowed spend. */
export function reserveCallUsd(task: PackageModelTask, inputUtf8Bytes: number): number {
  if (!Number.isSafeInteger(inputUtf8Bytes) || inputUtf8Bytes < 0)
    throw new Error("invalid_input_size");
  const p = PACKAGE_MODEL_POLICIES[task];
  // Search max_uses is not a bound on billable model/context iterations.
  if (p.maxWebSearches) throw new Error("bounded_research_adapter_required");
  return (
    Math.ceil(
      (inputUtf8Bytes + 2048) * p.inputUsdPerMillion + p.maxTokens * p.outputUsdPerMillion,
    ) / 1_000_000
  );
}

export function actualCallUsd(
  task: PackageModelTask,
  inputTokens: number,
  outputTokens: number,
  webSearches = 0,
): number {
  if ([inputTokens, outputTokens, webSearches].some((n) => !Number.isSafeInteger(n) || n < 0))
    throw new Error("invalid_usage");
  const p = PACKAGE_MODEL_POLICIES[task];
  const lowHaiku = p.modelId === fast.modelId && inputTokens <= 100_000;
  return (
    (inputTokens * (lowHaiku ? 0.1 : p.inputUsdPerMillion) +
      outputTokens * (lowHaiku ? 0.5 : p.outputUsdPerMillion)) /
      1_000_000 +
    webSearches * 0.01
  );
}
