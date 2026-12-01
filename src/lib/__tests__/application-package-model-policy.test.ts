import { describe, expect, it } from "vitest";
import {
  PACKAGE_MODEL_POLICIES,
  PACKAGE_BUDGET_USD,
  PACKAGE_MAX_MODEL_CALLS,
  actualCallUsd,
  packageProfileSpec,
  reserveCallUsd,
  type PackageModelTask,
} from "../../../supabase/functions/_shared/application-package/model-policy";

describe("oppgavespesifikk kvalitet og kostnad", () => {
  it("bounds shortening effort and leaves room for a complete claim check without raising the package cap", () => {
    expect(packageProfileSpec("rewrite").request_options.output_config.effort).toBe("low");
    expect(packageProfileSpec("claim_review").max_tokens).toBe(12000);
    expect(packageProfileSpec("claim_review").request_options.output_config.effort).toBe("medium");
    expect(packageProfileSpec("claim_review").profile_key).toMatch(/_v2$/);
    expect(PACKAGE_BUDGET_USD).toBe(2);
    expect(PACKAGE_MAX_MODEL_CALLS).toBe(32);
  });
  it("gives ad extraction room for complete JSON without consuming output on thinking", () => {
    const ad = packageProfileSpec("ad_analysis");
    expect(ad.max_tokens).toBe(8000);
    expect(ad.request_options.thinking).toEqual({ type: "disabled" });
    expect(packageProfileSpec("matching").request_options.thinking).toEqual({ type: "adaptive" });
  });
  it("holder dyreste modell til den kritiske vurderingen og alle oppgaver eksplisitte", () => {
    const tasks = Object.keys(PACKAGE_MODEL_POLICIES) as PackageModelTask[];
    expect(tasks).toHaveLength(10);
    expect(tasks.filter((t) => PACKAGE_MODEL_POLICIES[t].modelId.includes("opus"))).toEqual([
      "assessment",
    ]);
    for (const task of tasks) {
      const profile = packageProfileSpec(task);
      expect(profile.task_key).toMatch(/^application_package_/);
      expect(profile.max_tokens).toBeGreaterThan(0);
      expect(profile.request_options).not.toHaveProperty("temperature");
      expect(profile.capabilities.supportsThinking).toBe(true);
    }
  });

  it("avgrenser research til tilgjengelige kilder uten ubegrensede serververktøysteg", () => {
    const amount = reserveCallUsd("company_research", 1000);
    expect(amount).toBeGreaterThan(0);
    expect(amount).toBeLessThan(PACKAGE_BUDGET_USD);
    expect(PACKAGE_MODEL_POLICIES.company_research.maxWebSearches).toBe(0);
    expect(() => reserveCallUsd("cv", -1)).toThrow("invalid_input_size");
  });

  it("bruker korrekt prisnivå rundt Haikus grense og teller websøk separat", () => {
    expect(actualCallUsd("ad_analysis", 100000, 1000)).toBeCloseTo(0.0105);
    expect(actualCallUsd("ad_analysis", 100001, 1000)).toBeCloseTo(0.0525005);
    expect(actualCallUsd("company_research", 1000, 1000, 2)).toBeCloseTo(0.0206);
  });
});
