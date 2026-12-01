import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AdInputLengthNotice } from "@/components/ad-input-length-notice";
import {
  characterCount,
  inspectCoverLetterInput,
  prepareCoverLetterInput,
} from "../../../supabase/functions/_shared/cover-letter-input";

describe("10 000 tegn og eksplisitt avkorting", () => {
  it.each([9999, 10000])("beholder alle %i annonsetegn uten bekreftelse", (length) => {
    const result = prepareCoverLetterInput({ adText: "ø".repeat(length), profile: {} }, undefined);
    expect(result.ok).toBe(true);
    expect(result.adText).toHaveLength(length);
    expect(result.warnings).toEqual([]);
  });

  it.each([undefined, false, "true", 1])(
    "avviser 10 001 tegn uten ekte bekreftelse (%s)",
    (consent) => {
      const result = prepareCoverLetterInput({ adText: "a".repeat(10001) }, consent);
      expect(result.ok).toBe(false);
      expect(result.warnings).toEqual([
        { field: "ad_text", characters: 10001, limit: 10000, omitted: 1 },
      ]);
    },
  );

  it("teller nøyaktig samme serialiserte profil som modellen mottar", () => {
    const profile = { bio: "æ".repeat(10000), skills: ["Norsk", "Ledelse"] };
    const before = JSON.stringify(profile);
    const inspected = inspectCoverLetterInput({ profile });
    expect(inspected.profileText).toBe(JSON.stringify(profile, null, 2));
    expect(inspected.warnings[0].characters).toBe(characterCount(inspected.profileText));
    expect(prepareCoverLetterInput({ profile }, false).ok).toBe(false);
    expect(JSON.stringify(profile)).toBe(before);
  });

  it("bruker separate grenser og beholder originalene etter bekreftet avkorting", () => {
    const input = { adText: "a".repeat(11000), profile: { bio: "b".repeat(12000) } };
    const before = JSON.stringify(input);
    const result = prepareCoverLetterInput(input, true);
    expect(result.ok).toBe(true);
    expect(characterCount(result.adText)).toBe(10000);
    expect(characterCount(result.profileText)).toBe(10000);
    expect(result.warnings.map((w) => w.field)).toEqual(["ad_text", "profile"]);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("lar ikke en tidligere bekreftelse gjelde en ny forespørsel", () => {
    expect(prepareCoverLetterInput({ adText: "x".repeat(10001) }, true).ok).toBe(true);
    expect(prepareCoverLetterInput({ adText: "y".repeat(10001) }, undefined).ok).toBe(false);
  });

  it("teller norske tegn og emoji uten å dele Unicode-par", () => {
    const text = "æøå😀".repeat(2500) + "🧑";
    expect(characterCount(text)).toBe(10001);
    const result = prepareCoverLetterInput({ adText: text }, true);
    expect(result.adText).toBe("æøå😀".repeat(2500));
    expect(characterCount(result.adText)).toBe(10000);
  });

  it("viser varsel bare over grensen og beholder muligheten til å forkorte", () => {
    const atLimit = renderToStaticMarkup(
      createElement(AdInputLengthNotice, { text: "a".repeat(10000) }),
    );
    const over = renderToStaticMarkup(
      createElement(AdInputLengthNotice, { text: "a".repeat(10001) }),
    );
    expect(atLimit).not.toContain("Teksten er lengre");
    expect(over).toContain("Teksten er lengre");
    expect(over).toContain("Ingen tekst slettes");
    expect(over).toContain('role="status"');
  });

  it("serveren håndhever samme regel før modellkall, og begge importskjermer varsler", () => {
    const source = readFileSync(
      new URL("../../../supabase/functions/generate-cover-letter/index.ts", import.meta.url),
      "utf8",
    );
    expect(source.indexOf("if (!prepared.ok)")).toBeLessThan(
      source.indexOf('fetch("https://api.anthropic.com'),
    );
    expect(source).not.toMatch(
      /ad_text\.slice\(0, 6000\)|JSON\.stringify\(profile, null, 2\)\.slice\(0, 8000\)/,
    );
    for (const file of ["applications/new.tsx", "applications/$id.tsx"]) {
      const screen = readFileSync(
        new URL(`../../routes/_authenticated/${file}`, import.meta.url),
        "utf8",
      );
      expect(screen).toContain("<AdInputLengthNotice");
      expect(screen).toContain("aria-describedby=");
    }
  });
});
