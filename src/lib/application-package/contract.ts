import { z } from "zod";
import { characterCount } from "@/lib/cover-letter-input";

export const PACKAGE_CONTRACT_VERSION = "1.3";
export const PACKAGE_PHASES = [
  "Grunnlag",
  "Treff og spørsmål",
  "CV",
  "Vurdering",
  "Søknadsbrev",
] as const;
const id = z.string().uuid();
const text = (max: number) => z.string().trim().min(1).max(max);
const nullableDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();
const localId = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/);

export const intakeSchema = z
  .object({
    purpose: z.enum(["tailored", "general"]).default("tailored"),
    goal: z.string().trim().max(1500).nullable().default(null),
    adText: z.string(),
    sourceUrl: z.string().url().nullable(),
    language: z.enum(["no", "en"]),
    languageSource: z.enum(["suggested", "user"]).optional(),
    linkedin: z.discriminatedUnion("choice", [
      z
        .object({
          choice: z.literal("provided"),
          url: z.string().refine((s) => {
            try {
              const u = new URL(s);
              return u.protocol === "https:" && /(^|\.)linkedin\.com$/i.test(u.hostname);
            } catch {
              return false;
            }
          }, "Bruk en gyldig LinkedIn-adresse."),
        })
        .strict(),
      z.object({ choice: z.literal("none"), url: z.null() }).strict(),
      z.object({ choice: z.literal("withheld"), url: z.null() }).strict(),
    ]),
    photoDocumentId: id.nullable(),
    contact: z
      .object({
        name: text(150),
        email: z.string().email().nullable(),
        phone: z.string().max(80).nullable(),
        location: z.string().max(150).nullable(),
      })
      .strict(),
    processingConfirmed: z.literal(true),
  })
  .strict()
  .superRefine((i, ctx) => {
    if (
      i.purpose === "tailored" &&
      (characterCount(i.adText.trim()) < 50 || characterCount(i.adText) > 10000)
    )
      ctx.addIssue({
        code: "custom",
        path: ["adText"],
        message: "Bruk 50–10 000 tegn fra annonsen.",
      });
    if (i.purpose === "general" && (i.adText !== "" || !i.goal?.trim()))
      ctx.addIssue({
        code: "custom",
        path: ["goal"],
        message: "Beskriv kort hvilken retning den generelle CV-en skal vise.",
      });
  });
export type PackageIntake = z.infer<typeof intakeSchema>;

export const requirementSchema = z
  .object({
    id: localId,
    text: text(600),
    quote: text(1200),
    importance: z.enum(["must", "important", "nice"]),
    kind: z.enum([
      "experience",
      "skill",
      "result",
      "education",
      "credential",
      "language",
      "condition",
    ]),
    mandatoryCredential: z.boolean(),
  })
  .strict();

export const adAnalysisSchema = z
  .object({
    role: text(200),
    company: text(200),
    summary: text(1800),
    requirements: z.array(requirementSchema).min(1).max(30),
    practicalConditions: z.array(text(400)).max(12),
  })
  .strict();
export type AdAnalysis = z.infer<typeof adAnalysisSchema>;

export const coverageSchema = z
  .object({
    requirementId: localId,
    status: z.enum([
      "strong",
      "partial",
      "unresolved",
      "eligibility_unconfirmed",
      "confirmed_unmet",
    ]),
    factIds: z.array(id).max(30),
    reason: text(1000),
  })
  .strict();
export const matchingSchema = z
  .object({
    coverage: z.array(coverageSchema).max(30),
    highlights: z
      .array(
        z
          .object({ factId: id, requirementIds: z.array(localId).max(15), reason: text(600) })
          .strict(),
      )
      .max(30),
  })
  .strict();
export type PackageMatching = z.infer<typeof matchingSchema>;

export const questionSchema = z
  .object({
    key: localId,
    kind: z.enum([
      "motivation",
      "direction",
      "unregistered_experience",
      "result",
      "qualification",
      "condition",
    ]),
    text: text(700),
    why: text(450),
    required: z.boolean(),
    factIds: z.array(id).max(10),
    requirementIds: z.array(localId).max(10),
  })
  .strict();
export const questionsSchema = z.object({ questions: z.array(questionSchema).max(5) }).strict();
export type PackageQuestion = z.infer<typeof questionSchema>;
export const answerSchema = z
  .object({
    key: localId,
    text: z.string().trim().max(5000),
    disposition: z.enum(["answered", "unsure", "no_experience", "cannot_quantify", "estimate"]),
  })
  .strict()
  .refine(
    (a) => a.disposition !== "answered" || a.text.length > 0,
    "Skriv et svar eller velg et av alternativene.",
  );
export type PackageAnswer = z.infer<typeof answerSchema>;

export const factChangeSchema = z
  .object({
    key: localId,
    answerKey: localId,
    atomType: z.enum([
      "role",
      "skill",
      "achievement",
      "metric",
      "education",
      "certification",
      "course",
      "project",
      "volunteer",
      "language",
    ]),
    content: text(2000),
    sourceQuote: text(5000),
    parentId: id.nullable(),
    parentFactKey: localId.nullable().default(null),
    eventStart: nullableDate,
    eventEnd: nullableDate,
    eventPrecision: z.enum(["day", "month", "year"]).nullable(),
    structuredData: z.record(
      z.union([
        z.string().max(5000),
        z.number().finite(),
        z.boolean(),
        z.null(),
        z.array(z.string().max(1000)).max(50),
      ]),
    ),
    isEstimate: z.boolean(),
    replacesFactId: id.nullable().optional(),
  })
  .strict()
  .refine(
    (f) => (f.eventStart === null) === (f.eventPrecision === null),
    "Dato og presisjon må følge hverandre.",
  )
  .refine(
    (f) => !f.eventEnd || !f.eventStart || f.eventEnd >= f.eventStart,
    "Sluttdato kan ikke komme før startdato.",
  );
export const factChangesSchema = z
  .object({ factChanges: z.array(factChangeSchema).max(15) })
  .strict();
export type PackageFactChange = z.infer<typeof factChangeSchema>;

export const dialogInputSchema = z
  .object({
    key: localId,
    target: z.enum(["highlight", "requirement", "question", "free"]),
    targetId: z.string().max(100),
    intent: z.enum(["wording", "correct", "add"]),
    replacesFactId: id.nullable(),
    text: z.string().max(5000),
    disposition: z.enum([
      "answered",
      "unsure",
      "no_experience",
      "cannot_quantify",
      "estimate",
      "skipped",
    ]),
  })
  .strict();
export type DialogInput = z.infer<typeof dialogInputSchema>;
export const dialogProposalSchema = z
  .object({
    formulation: z.string().trim().max(3000),
    facts: z.array(factChangeSchema).max(5),
    existingFactIds: z.array(id).max(20),
  })
  .strict();
export type DialogProposal = z.infer<typeof dialogProposalSchema>;
export type DialogItem = DialogInput & {
  before?: { id: string; type: string | null; content: string } | null;
  sourceVersion: number;
  proposal: (DialogProposal & { hash: string; sourceVersion: number; contextHash?: string }) | null;
  acceptedHash: string | null;
  history: Array<{
    text: string;
    sourceVersion: number;
    acceptedHash: string | null;
    formulation?: string;
    proposalHash?: string;
  }>;
};
export type PackageDialog = {
  items: DialogItem[];
  activeKey: string | null;
  finalizedHash: string | null;
};

export const documentBlockSchema = z
  .object({
    id: localId,
    section: z.enum([
      "headline",
      "summary",
      "skills",
      "experience",
      "education",
      "certifications",
      "languages",
      "earlier",
      "letter",
    ]),
    text: text(5000),
    factIds: z.array(id).max(40),
    requirementIds: z.array(localId).max(30),
    locked: z.boolean().default(false),
  })
  .strict();
export type PackageBlock = z.infer<typeof documentBlockSchema>;
export const cvDraftSchema = z
  .object({ blocks: z.array(documentBlockSchema).min(1).max(45) })
  .strict();
export const letterDraftSchema = z
  .object({ mainThread: text(450), blocks: z.array(documentBlockSchema).min(1).max(8) })
  .strict();

export const claimChecksSchema = z
  .object({
    claims: z
      .array(
        z
          .object({
            blockId: localId,
            text: text(1200),
            factIds: z.array(id).max(15),
            verdict: z.enum(["supported", "partial", "unsupported", "contradicted"]),
            reason: text(900),
          })
          .strict(),
      )
      .max(150),
  })
  .strict();
export type PackageClaimChecks = z.infer<typeof claimChecksSchema>;

export const researchSchema = z
  .object({
    status: z.enum(["sourced", "limited"]),
    summary: text(3000),
    facts: z.array(z.object({ text: text(800), sourceUrl: z.string().url() }).strict()).max(10),
    assessments: z.array(text(700)).max(6),
    sources: z.array(z.object({ url: z.string().url(), title: text(300) }).strict()).max(10),
  })
  .strict();
export type PackageResearch = z.infer<typeof researchSchema>;

export const assessmentSchema = z
  .object({
    fit: text(1500),
    strengthen: z.array(text(700)).max(5),
    differentiation: z.array(text(700)).max(5),
    gaps: z.array(text(700)).max(8),
    risks: z.array(text(700)).max(8),
    interviewQuestions: z.array(text(600)).min(2).max(3),
    improvementQuestions: z.array(text(600)).max(3),
  })
  .strict();
export type PackageAssessment = z.infer<typeof assessmentSchema>;

export type PackageIssue = { code: string; message: string; blocking: boolean; blockId?: string };
export type PackageDocumentVersion = {
  documentId: string;
  version: number;
  kind: "cv" | "letter";
  revision: number;
  contentHash: string;
  blocks: PackageBlock[];
  issues: PackageIssue[];
  approved: boolean;
  assessed: boolean;
  assessment: PackageAssessment | null;
  createdAt: string;
};

export type ApplicationPackageView = {
  dialog?: PackageDialog;
  contractVersion: typeof PACKAGE_CONTRACT_VERSION;
  id: string;
  applicationId: string | null;
  purpose: "tailored" | "general";
  revision: number;
  version: number;
  phase: number;
  status: "draft" | "running" | "requires_input" | "ready_for_review" | "completed" | "failed";
  nextAction: string;
  savedAt: string;
  intake: PackageIntake | null;
  analysis: AdAnalysis | null;
  matching: PackageMatching | null;
  previousMatching?: PackageMatching | null;
  research: PackageResearch | null;
  questions: PackageQuestion[];
  answers: PackageAnswer[];
  factChanges: Array<
    PackageFactChange & { status: "pending" | "confirmed" | "excluded"; atomId?: string }
  >;
  facts: Array<{
    id: string;
    type: string | null;
    content: string;
    documentation: string;
    roleId: string | null;
  }>;
  selectedFactIds: string[];
  cv: PackageDocumentVersion | null;
  letter: PackageDocumentVersion | null;
  assessment: PackageAssessment | null;
  versions: PackageDocumentVersion[];
  capabilities: { docx: boolean; pdf: boolean; photo: boolean };
  activeRun: { id: string; step: string; status: string } | null;
  error: { code: string; message: string; retryable: boolean } | null;
};

export const packageCommandSchema = z.discriminatedUnion("command", [
  z
    .object({
      command: z.literal("saveDialogItem"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      expectedSourceVersion: z.number().int().nonnegative(),
      item: dialogInputSchema,
    })
    .strict(),
  z
    .object({
      command: z.literal("proposeDialogItem"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      key: localId,
      sourceVersion: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      command: z.literal("acceptDialogItem"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      key: localId,
      proposalHash: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  z
    .object({
      command: z.literal("saveDialogSelection"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      selectedFactIds: z.array(id).max(1000),
    })
    .strict(),
  z
    .object({
      command: z.literal("finishDialog"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ command: z.literal("createOrResumeGeneralPackage") }).strict(),
  z.object({ command: z.literal("createOrResumePackage"), applicationId: id }).strict(),
  z.object({ command: z.literal("getPackage"), packageId: id }).strict(),
  z
    .object({
      command: z.literal("setDocumentLanguage"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      language: z.enum(["no", "en"]),
    })
    .strict(),
  z
    .object({
      command: z.literal("saveIntake"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      intake: intakeSchema,
      startAnalysis: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      command: z.literal("startAnalysis"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      command: z.literal("submitAnswers"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      answers: z.array(answerSchema).max(5),
      selectedFactIds: z.array(id).max(1000),
    })
    .strict(),
  z
    .object({
      command: z.literal("confirmFactChanges"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
      changes: z
        .array(
          z
            .object({ key: localId, confirm: z.boolean(), edited: factChangeSchema.optional() })
            .strict(),
        )
        .max(15),
    })
    .strict(),
  z
    .object({
      command: z.literal("generateCv"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      command: z.literal("updateBlock"),
      packageId: id,
      documentId: id,
      contentHash: z.string().regex(/^[0-9a-f]{64}$/),
      block: documentBlockSchema,
    })
    .strict(),
  z
    .object({
      command: z.literal("reviewClaims"),
      packageId: id,
      documentId: id,
      contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  z
    .object({
      command: z.literal("getAssessment"),
      packageId: id,
      documentId: id,
      contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  z
    .object({
      command: z.literal("approveDocumentVersion"),
      packageId: id,
      documentId: id,
      contentHash: z.string().regex(/^[0-9a-f]{64}$/),
      revision: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      command: z.literal("generateLetter"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      command: z.literal("finishCvOnly"),
      packageId: id,
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      command: z.literal("requestExport"),
      packageId: id,
      documentId: id,
      contentHash: z.string().regex(/^[0-9a-f]{64}$/),
      withoutPhoto: z.boolean(),
    })
    .strict(),
  z.object({ command: z.literal("retryRun"), packageId: id, runId: id }).strict(),
]);
export type PackageCommand = z.infer<typeof packageCommandSchema>;
