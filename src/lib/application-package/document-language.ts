import type { PackageIntake } from "./contract";

const ENGLISH = new Set(
  "the and with you your we our are will this have experience skills requirements responsibilities apply job about".split(
    " ",
  ),
);
const NORWEGIAN = new Set(
  "og er du deg din dine vi vår våre med som til har skal søker stilling arbeidsoppgaver kvalifikasjoner erfaring søknad ønsker hos".split(
    " ",
  ),
);

/** Conservative local detection; ambiguous/mixed ads keep the existing choice. */
export function suggestedDocumentLanguage(adText: string): PackageIntake["language"] | null {
  const words = adText.toLocaleLowerCase("nb-NO").match(/\p{L}+/gu) ?? [];
  const score = (vocabulary: Set<string>) => words.filter((word) => vocabulary.has(word)).length;
  const en = score(ENGLISH),
    no = score(NORWEGIAN);
  if (en >= 5 && en >= no * 1.7) return "en";
  if (no >= 5 && no >= en * 1.7) return "no";
  return null;
}

export function suggestedDocumentIntake(intake: PackageIntake): PackageIntake {
  if (intake.languageSource === "user" || intake.purpose === "general") return intake;
  const language = suggestedDocumentLanguage(intake.adText);
  return language ? { ...intake, language, languageSource: "suggested" } : intake;
}
