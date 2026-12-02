import { describe, expect, it } from "vitest";
import { containsPattern, quoteFilterValue } from "@/lib/postgrest-filter";

/** Leser en sitert verdi slik filterspråket gjør, og returnerer resten. */
function readQuoted(input: string): { value: string; rest: string } {
  expect(input.startsWith('"')).toBe(true);
  let value = "";
  let i = 1;
  for (; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === "\\") {
      value += input[i + 1] ?? "";
      i++;
    } else if (ch === '"') {
      break;
    } else {
      value += ch;
    }
  }
  return { value, rest: input.slice(i + 1) };
}

describe("filterverdier fra brukertekst", () => {
  it("holder komma, parenteser og punktum inne i én verdi", () => {
    const attack = "x,tier.eq.premium),or(id.not.is.null";
    const quoted = containsPattern(attack)!;
    const { value, rest } = readQuoted(quoted);
    expect(value).toBe(`%${attack}%`);
    expect(rest).toBe("");
  });

  it("lar ikke anførselstegn eller rømmetegn avslutte verdien", () => {
    for (const attack of ['a",id.neq.0', 'a\\",id.neq.0', 'a\\']) {
      const { value, rest } = readQuoted(quoteFilterValue(attack));
      expect(value).toBe(attack);
      expect(rest).toBe("");
    }
  });

  it("fjerner jokertegn og gir ikke filter for tom søketekst", () => {
    expect(containsPattern("a%b_c*d\\")).toBe('"%abcd%"');
    expect(containsPattern(" %_* ")).toBeNull();
  });
});
