/**
 * Felles celleformatering for CSV-eksport.
 *
 * Tekst som starter med =, +, -, @, tabulator eller linjeskift tolkes som
 * formel av regneark. Slike verdier får en apostrof foran, slik at de vises
 * som ren tekst. Ekte tall (typen number) røres ikke.
 */
const FORMULA_START = /^[=+\-@\t\r\n]/;
const NEEDS_QUOTES = /[",;\n\r]/;

export function csvCell(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  const raw = Array.isArray(value) ? value.join(" | ") : String(value);
  const safe = FORMULA_START.test(raw.trimStart()) ? `'${raw}` : raw;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
