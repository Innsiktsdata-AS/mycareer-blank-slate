import { expect, test } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import {
  suggestedDocumentLanguage,
  suggestedDocumentIntake,
} from "../application-package/document-language";
import { buildPackageDocx } from "../application-package/docx";
import { buildPackagePrompt } from "../application-package/domain";
import type { PackageIntake } from "../application-package/contract";

const english =
  "We are looking for an AI Advisor. You will work with our teams and our customers. Your experience and skills will help you lead the work.";
const norwegian =
  "Vi søker en rådgiver med erfaring. Du vil jobbe med våre kunder og våre team. Din erfaring og dine ønsker er viktige for oss. Vi ønsker deg med på laget.";
const intake: PackageIntake = {
  purpose: "tailored",
  goal: null,
  adText: english,
  sourceUrl: null,
  language: "no",
  linkedin: { choice: "withheld", url: null },
  photoDocumentId: null,
  contact: { name: "Kari", email: null, phone: null, location: null },
  processingConfirmed: true,
};

test("English and Norwegian ads suggest their own language while ambiguous text keeps the choice", () => {
  expect(suggestedDocumentLanguage(english)).toBe("en");
  expect(suggestedDocumentLanguage(norwegian)).toBe("no");
  expect(suggestedDocumentLanguage("Senior AI Advisor")).toBeNull();
  expect(suggestedDocumentLanguage(english + " " + norwegian)).toBeNull();
  expect(suggestedDocumentIntake(intake)).toMatchObject({
    language: "en",
    languageSource: "suggested",
  });
  expect(suggestedDocumentIntake({ ...intake, adText: norwegian, language: "en" })).toMatchObject({
    language: "no",
  });
});
test("an explicit user choice overrides the ad and general CVs keep their chosen language", () => {
  expect(suggestedDocumentIntake({ ...intake, languageSource: "user" }).language).toBe("no");
  expect(
    suggestedDocumentIntake({ ...intake, purpose: "general", goal: "Ledelse", adText: "" })
      .language,
  ).toBe("no");
});
test("document prompts and Word labels use the chosen language while guidance remains Norwegian", () => {
  const selected = suggestedDocumentIntake(intake);
  const basis = {
    intake: selected,
    context: { schemaVersion: "1.0" as const, facts: [], preferences: [], excludedFactCount: 0 },
    selectedFactIds: [],
  };
  for (const step of ["cv", "letter"] as const) {
    const prompt = buildPackagePrompt(step, basis);
    expect(JSON.parse(prompt.data).intake.language).toBe("en");
    expect(prompt.system).toContain("explanations and questions are Norwegian");
    const zip = unzipSync(
      buildPackageDocx(
        selected,
        [
          {
            id: "b1",
            section: step === "cv" ? "experience" : "letter",
            text: "Led customer projects.",
            factIds: [],
            requirementIds: [],
            locked: false,
          },
        ],
        step,
      ),
    );
    const xml = strFromU8(zip["word/document.xml"]);
    expect(xml).toContain(step === "cv" ? "Experience" : "Kind regards");
    expect(xml).not.toMatch(/KI-generert|AI-generated/i);
    expect(strFromU8(zip["word/styles.xml"])).toContain("en-GB");
  }
});
