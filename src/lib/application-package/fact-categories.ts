import type { PackageFactChange } from "./contract";

type AtomType = PackageFactChange["atomType"];

/** User-facing categories group storage subtypes without changing the AI proposal. */
export const FACT_CATEGORIES = [
  { id: "skill", label: "Kompetanse", help: "Det du kan og behersker.", defaultType: "skill" },
  {
    id: "result",
    label: "Resultat",
    help: "Det du har oppnådd, og hvilken effekt arbeidet har hatt – med eller uten tall.",
    defaultType: "achievement",
  },
  {
    id: "experience",
    label: "Erfaring",
    help: "Roller, arbeidsoppgaver, ansvar, prosjekter og frivillig arbeid.",
    defaultType: "project",
  },
  {
    id: "certification",
    label: "Sertifikat/løyve",
    help: "Formelle sertifiseringer, godkjenninger og tillatelser.",
    defaultType: "certification",
  },
  {
    id: "course",
    label: "Kurs",
    help: "Kurs eller opplæring du har gjennomført.",
    defaultType: "course",
  },
  {
    id: "education",
    label: "Utdanning",
    help: "Formell utdanning, grader og studier.",
    defaultType: "education",
  },
  {
    id: "language",
    label: "Språk",
    help: "Språk du behersker, og eventuelt nivå.",
    defaultType: "language",
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  help: string;
  defaultType: AtomType;
}>;

export type FactCategoryId = (typeof FACT_CATEGORIES)[number]["id"];

const CATEGORY_BY_TYPE: Record<AtomType, FactCategoryId> = {
  skill: "skill",
  achievement: "result",
  metric: "result",
  role: "experience",
  project: "experience",
  volunteer: "experience",
  certification: "certification",
  course: "course",
  education: "education",
  language: "language",
};

export function factCategory(atomType: AtomType) {
  return FACT_CATEGORIES.find((category) => category.id === CATEGORY_BY_TYPE[atomType])!;
}

export function atomTypeForCategory(categoryId: FactCategoryId, proposedType: AtomType): AtomType {
  // Re-selecting the AI category must preserve a metric, role or voluntary role.
  if (factCategory(proposedType).id === categoryId) return proposedType;
  // A manual switch to experience does not assert an employment relationship.
  return FACT_CATEGORIES.find((category) => category.id === categoryId)!.defaultType;
}
