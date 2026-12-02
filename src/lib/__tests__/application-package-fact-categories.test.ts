import { expect, test } from "vitest";
import {
  FACT_CATEGORIES,
  atomTypeForCategory,
  factCategory,
} from "../application-package/fact-categories";

test("each user-facing category occurs once, including grouped results and experience", () => {
  expect(new Set(FACT_CATEGORIES.map((c) => c.label)).size).toBe(FACT_CATEGORIES.length);
  expect(factCategory("achievement").id).toBe(factCategory("metric").id);
  expect(factCategory("role").id).toBe(factCategory("project").id);
  expect(factCategory("role").id).toBe(factCategory("volunteer").id);
});

test("accepting or returning to the proposed category preserves every storage subtype", () => {
  const types = [
    "role",
    "project",
    "volunteer",
    "achievement",
    "metric",
    "skill",
    "certification",
    "course",
    "education",
    "language",
  ] as const;
  for (const type of types) {
    expect(atomTypeForCategory(factCategory(type).id, type)).toBe(type);
  }
});

test("manual category changes do not invent employment or force a result into a metric", () => {
  expect(atomTypeForCategory("experience", "skill")).toBe("project");
  expect(atomTypeForCategory("result", "project")).toBe("achievement");
  expect(atomTypeForCategory("certification", "course")).toBe("certification");
});
