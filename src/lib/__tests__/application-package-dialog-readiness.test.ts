import { expect, test } from "vitest";
import { dialogReadiness } from "../application-package/dialog-readiness";
import type {
  DialogItem,
  PackageQuestion,
  PackageFactChange,
} from "../application-package/contract";

const questions: PackageQuestion[] = [1, 2, 3, 4, 5].map((n) => ({
  key: `q${n}`,
  kind: "unregistered_experience",
  text: `Spørsmål ${n}`,
  why: "Relevant erfaring",
  required: n <= 3,
  factIds: [],
  requirementIds: [],
}));
const item = (n: number, accepted = false): DialogItem => ({
  key: `q_q${n}`,
  target: "question",
  targetId: `q${n}`,
  intent: "add",
  replacesFactId: null,
  text: "Mitt svar",
  disposition: "answered",
  sourceVersion: 1,
  history: [],
  acceptedHash: accepted ? `hash${n}` : null,
  proposal: {
    formulation: "Min formulering",
    existingFactIds: [],
    facts: [],
    hash: `hash${n}`,
    sourceVersion: 1,
  },
});

test("five saved answers and no pending facts still expose the three unreviewed answers", () => {
  const items = [item(1, true), item(2, true), item(3), item(4), { ...item(5), proposal: null }];
  const result = dialogReadiness(questions, items, []);
  expect(result.missingRequired).toEqual([]);
  expect(result.pendingFacts).toEqual([]);
  expect(result.unreviewedItems.map((i) => i.targetId)).toEqual(["q3", "q4", "q5"]);
  expect(result.ready).toBe(false);
});

test("fact approval and formulation selection are separate explicit decisions", () => {
  const fact: PackageFactChange & { status: "pending" | "confirmed" } = {
    key: "f1",
    answerKey: "q_q1",
    atomType: "skill",
    content: "Behersker Claude.",
    sourceQuote: "Behersker Claude.",
    parentId: null,
    parentFactKey: null,
    eventStart: null,
    eventEnd: null,
    eventPrecision: null,
    structuredData: {},
    isEstimate: false,
    status: "pending",
  };
  const items = [item(1), item(2, true), item(3, true)];
  expect(dialogReadiness(questions, items, [fact]).pendingFacts[0].content).toBe(fact.content);
  expect(dialogReadiness(questions, items, [{ ...fact, status: "confirmed" }]).ready).toBe(false);
  items[0] = item(1, true);
  expect(dialogReadiness(questions, items, [fact]).ready).toBe(false);
  expect(dialogReadiness(questions, items, [{ ...fact, status: "confirmed" }]).ready).toBe(true);
});

test("unsure and optional skips need no AI but a skipped required answer remains visible", () => {
  const items = questions.map((_, i) => ({
    ...item(i + 1),
    disposition: "unsure" as const,
    text: "",
    proposal: null,
  }));
  expect(dialogReadiness(questions, items, []).ready).toBe(true);
  const skipped = { ...item(1), disposition: "skipped" as const, text: "Gammelt svar" };
  const result = dialogReadiness(questions, [skipped, ...items.slice(1)], []);
  expect(result.missingRequired.map((x) => x.question.key)).toEqual(["q1"]);
  expect(result.ready).toBe(false);
});

test("an old accepted proposal cannot finalize an edited answer and legacy answers remain readable", () => {
  expect(
    dialogReadiness(
      questions,
      [{ ...item(1, true), sourceVersion: 2 }, item(2, true), item(3, true)],
      [],
    ).unreviewedItems.map((i) => i.key),
  ).toEqual(["q_q1"]);
  expect(
    dialogReadiness(
      questions,
      [],
      [],
      questions
        .filter((q) => q.required)
        .map((q) => ({ key: q.key, text: "", disposition: "unsure" })),
    ).ready,
  ).toBe(true);
});
