/**
 * Tilgangslenker lages bare fra en kryptografisk tilfeldighetskilde.
 * Mangler den, feiler kallet — det finnes ingen svakere reserve.
 */
export function generateAccessToken(): string {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
