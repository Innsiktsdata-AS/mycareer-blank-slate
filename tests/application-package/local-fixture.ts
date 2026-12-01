import { homedir } from "node:os";
import { join } from "node:path";
import type { ModelCallInput } from "../../src/lib/ai-model/types";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { PackageIntake } from "../../src/lib/application-package/contract";
export const PRIVATE =
  process.env.KARRIERENMIN_PACKAGE_TEST_DIR ??
  join(homedir(), ".codex/test-envs/karrierenmin-soknadspakke-2026-12-01");
export function localEnvironment() {
  const d = JSON.parse(readFileSync(PRIVATE + "/local-runtime.json", "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:55321$/.test(d.API_URL))
    throw new Error("isolated_local_api_required");
  const settings = JSON.parse(readFileSync(PRIVATE + "/package-runtime.json", "utf8"));
  Object.assign(process.env, settings);
  return {
    db: createClient(d.API_URL, d.SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
    runtime: d,
  };
}
export async function fixture() {
  const { db, runtime } = localEnvironment();
  const password = "LocalOnly-" + randomUUID() + "!";
  const email = `test-${randomUUID()}@example.invalid`;
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Kari Eksempel" },
  });
  if (error) throw error;
  const userId = data.user.id;
  const appId = randomUUID();
  const check = async (p: PromiseLike<{ data: unknown; error: unknown }>) => {
    const r = await p;
    if (r.error) throw r.error;
    return r.data;
  };
  await check(
    db
      .from("profiles")
      .insert({ id: userId, full_name: "Kari Eksempel", onboarding_completed: true }),
  );
  await check(
    db.from("applications").insert({
      id: appId,
      user_id: userId,
      company_name: "FjordTek testbedrift",
      role_title: "Prosjektleder",
      notes: "Syntetisk testgrunnlag",
    }),
  );
  const role = randomUUID(),
    achievement = randomUUID(),
    metric = randomUUID(),
    education = randomUUID(),
    cert = randomUUID();
  const base = {
    user_id: userId,
    atom_kind: "evidens",
    structured_data: {},
    confidence: "verified",
    user_confirmed: true,
    is_active: true,
    source_type: "user_input",
    attestation: "selvrapportert",
  };
  await check(
    db.from("career_atoms").insert([
      {
        ...base,
        id: role,
        atom_type: "role",
        content_no:
          "Prosjektleder i Eksempel AS fra 2020 til 2025. Ledet tverrfaglige IT-prosjekter og samarbeidet med kunder.",
        event_start: "2020-01-01",
        event_end: "2025-12-31",
        event_precision: "year",
      },
      {
        ...base,
        id: achievement,
        atom_type: "achievement",
        parent_atom_id: role,
        content_no:
          "Ledet innføring av felles leveranseplan og faste kundemøter. Teamet fikk bedre oversikt og tydeligere prioriteringer.",
      },
      {
        ...base,
        id: metric,
        atom_type: "metric",
        parent_atom_id: achievement,
        content_no:
          "Internt anslag: 20 prosent kortere gjennomløpstid for leveranser i prosjektet.",
        structured_data: { is_estimate: true, value: 20, unit: "prosent" },
      },
      {
        ...base,
        id: education,
        atom_type: "education",
        content_no: "Bachelor i informatikk ved Eksempeluniversitetet, fullført i 2019.",
        event_start: "2019-01-01",
        event_precision: "year",
      },
      {
        ...base,
        id: cert,
        atom_type: "certification",
        content_no: "PRINCE2 Foundation, oppnådd i 2021. Ingen dokumentert utløpsdato.",
        event_start: "2021-01-01",
        event_precision: "year",
      },
    ]),
  );
  const intake: PackageIntake = {
    purpose: "tailored",
    goal: null,
    adText:
      "FjordTek testbedrift søker prosjektleder. Du skal lede tverrfaglige IT-prosjekter, samarbeide tett med kunder og skape bedre leveranser. Vi krever erfaring med prosjektledelse og god skriftlig norsk. Relevant høyere utdanning er ønskelig. PRINCE2 er en fordel. Arbeidssted er Bergen. Vi verdsetter ærlige resultater og god struktur.",
    sourceUrl: null,
    language: "no",
    linkedin: { choice: "withheld", url: null },
    photoDocumentId: null,
    contact: {
      name: "Kari Eksempel",
      email: "kari@example.invalid",
      phone: null,
      location: "Bergen",
    },
    processingConfirmed: true,
  };
  mkdirSync(PRIVATE + "/artifacts", { recursive: true });
  writeFileSync(
    PRIVATE + "/last-synthetic-user.json",
    JSON.stringify({ email, password, userId, appId }),
    { mode: 0o600 },
  );
  return {
    db,
    runtime,
    userId,
    appId,
    intake,
    ids: { role, achievement, metric, education, cert },
  };
}
export function syntheticModel() {
  return {
    configured: async () => true,
    call: async (input: ModelCallInput) => {
      const d = JSON.parse(input.messages[0].content.slice(6)) as {
        context?: { facts: Array<{ id: string; type: string; content: string }> };
        analysis?: { requirements: Array<{ id: string }> };
        intake: { purpose: string };
        blocks: Array<{ id: string; text: string; factIds: string[] }>;
      };
      const f = d.context?.facts ?? [];
      const req = d.analysis?.requirements ?? [];
      let out: unknown;
      if (input.system.includes("Extract only explicit new career facts"))
        out = { factChanges: [] };
      else if (input.profile.taskKey.endsWith("_ad_analysis"))
        out = {
          role: "Prosjektleder",
          company: "FjordTek testbedrift",
          summary: "Prosjektledelse og kundesamarbeid.",
          requirements: [
            {
              id: "r1",
              text: "Erfaring med prosjektledelse",
              quote: "erfaring med prosjektledelse",
              importance: "must",
              kind: "experience",
              mandatoryCredential: false,
            },
          ],
          practicalConditions: ["Bergen"],
        };
      else if (input.profile.taskKey.endsWith("_matching"))
        out = {
          coverage: req.map((r: { id: string }) => ({
            requirementId: r.id,
            status: "strong",
            factIds: [f[0].id],
            reason: "Godkjent erfaring.",
          })),
          highlights: [{ factId: f[0].id, requirementIds: ["r1"], reason: "Relevant erfaring." }],
        };
      else if (input.profile.taskKey.endsWith("_questions"))
        out = {
          questions: [
            {
              key: "motivation",
              kind: d.intake.purpose === "general" ? "direction" : "motivation",
              text: "Hvorfor vil du søke denne jobben?",
              why: "Brevet skal bruke dine egne grunner.",
              required: true,
              factIds: [],
              requirementIds: [],
            },
          ],
        };
      else if (input.profile.taskKey.endsWith("_cv"))
        out = {
          blocks: [
            {
              id: "experience",
              section: "experience",
              text: f.find((x) => x.type === "role").content,
              factIds: [f.find((x) => x.type === "role").id],
              requirementIds: d.intake.purpose === "general" ? [] : ["r1"],
              locked: false,
            },
          ],
        };
      else if (input.profile.taskKey.endsWith("_letter"))
        out = {
          mainThread: "Struktur i leveranser",
          blocks: [
            {
              id: "letter",
              section: "letter",
              text:
                "Jeg søker fordi jeg vil arbeide tettere med kunder. " +
                f.find((x) => x.type === "role").content,
              factIds: [f.find((x) => x.type === "role").id],
              requirementIds: d.intake.purpose === "general" ? [] : ["r1"],
              locked: false,
            },
          ],
        };
      else if (input.profile.taskKey.endsWith("_claim_review"))
        out = {
          claims: d.blocks.map((b) => ({
            blockId: b.id,
            text: b.text,
            factIds: b.factIds,
            verdict: b.text.includes("999%") ? "unsupported" : "supported",
            reason: b.text.includes("999%")
              ? "Tallet har ikke belegg."
              : "Stemmer med godkjent grunnlag.",
          })),
        };
      else
        out = {
          fit: "Relevant prosjektledererfaring.",
          strengthen: ["Konkretiser eget bidrag."],
          differentiation: ["Kundearbeid."],
          gaps: [],
          risks: [],
          interviewQuestions: ["Hvordan følger du opp kunder?", "Hvordan prioriterer du?"],
          improvementQuestions: [],
        };
      return {
        ok: true as const,
        text: JSON.stringify(out),
        stopReason: "end_turn",
        requestId: "synthetic-" + input.correlationId,
        usage: { inputTokens: 200, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 },
        modelId: input.profile.modelId,
        apiVersion: "2023-06-01",
        requestOptionsSnapshot: input.profile.requestOptions,
        durationMs: 1,
        retryCount: 0,
      };
    },
  };
}
