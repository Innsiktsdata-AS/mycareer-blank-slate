/**
 * Trygg innsetting av brukertekst i filterstrenger (`.or()` / `.filter()`).
 *
 * Filterstrengen har egen syntaks (komma, parenteser, punktum). Tekst som
 * settes rett inn kan derfor legge til egne vilkår. Verdien pakkes alltid i
 * anførselstegn, der bare `\` og `"` har betydning og begge rømmes.
 */
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Mønster for «inneholder»-søk (ilike/like), ferdig sitert. Jokertegn og
 * rømmetegn fjernes fra søketeksten. Tom tekst gir `null` (ikke noe filter).
 */
export function containsPattern(term: string): string | null {
  const cleaned = term.replace(/[\\%_*]/g, "").trim();
  if (!cleaned) return null;
  return quoteFilterValue(`%${cleaned}%`);
}
