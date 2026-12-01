import type { DialogItem, PackageAnswer, PackageFactChange, PackageQuestion } from "./contract";

type FactDecision = PackageFactChange & { status: "pending" | "confirmed" | "excluded" };

/** Shared completion requirements: the summary must expose every server blocker. */
export function dialogReadiness(
  questions: readonly PackageQuestion[],
  items: readonly DialogItem[],
  factChanges: readonly FactDecision[],
  legacyAnswers: readonly PackageAnswer[] = [],
) {
  const missingRequired = questions.flatMap((question, index) => {
    if (!question.required) return [];
    const item = items.find((i) => i.target === "question" && i.targetId === question.key);
    const answer = item ?? legacyAnswers.find((a) => a.key === question.key);
    if (
      !answer ||
      item?.disposition === "skipped" ||
      (["answered", "estimate"].includes(answer.disposition) && !answer.text.trim())
    )
      return [{ question, index }];
    return [];
  });
  const unreviewedItems = items.filter((item) => {
    const question = questions.find((q) => item.target === "question" && q.key === item.targetId);
    if (missingRequired.some(({ question: q }) => q.key === question?.key)) return false;
    if (!item.text.trim() && !question?.required) return false;
    if (
      ["unsure", "no_experience", "skipped"].includes(item.disposition) ||
      (item.disposition === "cannot_quantify" && !item.text.trim())
    )
      return false;
    return (
      !item.proposal ||
      item.proposal.sourceVersion !== item.sourceVersion ||
      item.acceptedHash !== item.proposal.hash
    );
  });
  const pendingFacts = factChanges.filter((f) => f.status === "pending");
  return {
    missingRequired,
    unreviewedItems,
    pendingFacts,
    ready:
      missingRequired.length === 0 && unreviewedItems.length === 0 && pendingFacts.length === 0,
  };
}
