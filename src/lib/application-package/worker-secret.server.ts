import { createHash, timingSafeEqual } from "node:crypto";
/** Sammenligner i konstant tid uten å lekke lengde. Tom eller manglende verdi avvises. */
export function workerSecretMatches(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(provided), digest(expected));
}
