// Pure policy shared by the browser and Edge Function. No runtime credentials.
export const COVER_LETTER_INPUT_LIMIT = 10_000;

export type InputLengthWarning = {
  field: "ad_text" | "profile";
  characters: number;
  limit: number;
  omitted: number;
};

/** Count Unicode code points, so a surrogate pair is never split. */
export function characterCount(text: string): number {
  return Array.from(text).length;
}

export function takeCharacters(text: string, limit = COVER_LETTER_INPUT_LIMIT): string {
  return Array.from(text).slice(0, limit).join("");
}

export function inspectCoverLetterInput(input: {
  adText?: string | null;
  profile?: Record<string, unknown> | null;
}) {
  const adText = input.adText ?? "";
  const profileText = JSON.stringify(input.profile ?? {}, null, 2);
  const warnings: InputLengthWarning[] = [];
  for (const [field, text] of [
    ["ad_text", adText],
    ["profile", profileText],
  ] as const) {
    const characters = characterCount(text);
    if (characters > COVER_LETTER_INPUT_LIMIT) {
      warnings.push({
        field,
        characters,
        limit: COVER_LETTER_INPUT_LIMIT,
        omitted: characters - COVER_LETTER_INPUT_LIMIT,
      });
    }
  }
  return { adText, profileText, warnings };
}

/** Oversized input must be acknowledged for this request before any model call. */
export function prepareCoverLetterInput(
  input: Parameters<typeof inspectCoverLetterInput>[0],
  allowTruncatedInput: unknown,
) {
  const inspected = inspectCoverLetterInput(input);
  if (inspected.warnings.length > 0 && allowTruncatedInput !== true) {
    return { ok: false as const, ...inspected };
  }
  return {
    ok: true as const,
    adText: takeCharacters(inspected.adText),
    profileText: takeCharacters(inspected.profileText),
    warnings: inspected.warnings,
  };
}
