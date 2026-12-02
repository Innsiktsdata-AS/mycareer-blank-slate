import { describe, expect, it, vi } from "vitest";
import { trustedWorkerOrigin } from "../../../supabase/functions/_shared/cv-skills/worker-kick.server";
import { answerUpdateSchema, questionUpdateSchema } from "@/lib/recruiter-survey.schemas";

describe("trustedWorkerOrigin", () => {
  it("bruker appens egne adresser", () => {
    expect(trustedWorkerOrigin("https://karrierenmin.no/api/cv/atomization-jobs")).toBe(
      "https://karrierenmin.no",
    );
    expect(trustedWorkerOrigin("https://www.karrierenmin.no/x")).toBe(
      "https://www.karrierenmin.no",
    );
    expect(
      trustedWorkerOrigin("https://id-preview--4cf3d398-92d8-4618-910c-9be52ac97cf5.lovable.app/x"),
    ).toBe("https://id-preview--4cf3d398-92d8-4618-910c-9be52ac97cf5.lovable.app");
    vi.stubEnv("NODE_ENV", "production");
    expect(trustedWorkerOrigin("http://localhost:8080/x")).toBe("https://karrierenmin.no");
    vi.stubEnv("NODE_ENV", "development");
    expect(trustedWorkerOrigin("http://localhost:8080/x")).toBe("http://localhost:8080");
    vi.unstubAllEnvs();
  });

  it("sender aldri hemmeligheten til en fremmed vert", () => {
    for (const url of [
      "https://evil.example/api/cv/atomization-jobs",
      "https://karrierenmin.no.evil.example/x",
      "https://evil-karrierenmin.no/x",
      "http://karrierenmin.no/x",
      "https://karrierenmin.no:8443/x",
      "https://id-preview--00000000-0000-0000-0000-000000000000.lovable.app/x",
      "ikke en adresse",
    ]) {
      expect(trustedWorkerOrigin(url)).toBe("https://karrierenmin.no");
    }
  });
});

const ID = "11111111-1111-4111-8111-111111111111";

describe("adminendringer i undersøkelsen", () => {
  it("godtar bare bryterne adminsiden har", () => {
    expect(questionUpdateSchema.parse({ id: ID, patch: { is_active: false } }).patch).toEqual({
      is_active: false,
    });
    expect(
      questionUpdateSchema.parse({
        id: ID,
        patch: { visibility_level: "full_only", sort_order: 3 },
      }).patch,
    ).toEqual({
      visibility_level: "full_only",
      sort_order: 3,
    });
    expect(answerUpdateSchema.parse({ id: ID, patch: { is_flagged: true } }).patch).toEqual({
      is_flagged: true,
    });
  });

  it("avviser andre felt og tomme endringer", () => {
    expect(() => questionUpdateSchema.parse({ id: ID, patch: { question_text: "x" } })).toThrow();
    expect(() =>
      questionUpdateSchema.parse({ id: ID, patch: { is_active: true, version_id: ID } }),
    ).toThrow();
    expect(() => questionUpdateSchema.parse({ id: ID, patch: {} })).toThrow();
    expect(() => questionUpdateSchema.parse({ id: "x", patch: { is_active: true } })).toThrow();
    expect(() => answerUpdateSchema.parse({ id: ID, patch: { text_answer: "endret" } })).toThrow();
    expect(() => answerUpdateSchema.parse({ id: ID, patch: { response_id: ID } })).toThrow();
  });
});
