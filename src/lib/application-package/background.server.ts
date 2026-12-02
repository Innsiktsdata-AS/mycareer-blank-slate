/**
 * Holder arbeid i live etter at HTTP-svaret er sendt eller klienten har koblet fra.
 *
 * Appserveren kjører på Cloudflare Workers. Der er `waitUntil` fra
 * `cloudflare:workers` den støttede mekanismen (opptil ca. 30 sekunder etter svaret).
 * `EdgeRuntime.waitUntil` finnes ikke der. Utviklingsserveren kjører på Node, der
 * modulen mangler og prosessen uansett lever videre.
 *
 * Dette er bare et ekstra vern. Hovedregelen er at forespørselen holdes åpen til
 * steget er ferdig, og at lease + planlagt jobb tar opp arbeid som likevel ble avbrutt.
 */
type WaitUntil = (work: Promise<unknown>) => void;
let cached: Promise<WaitUntil | null> | undefined;
function resolveWaitUntil(): Promise<WaitUntil | null> {
  cached ??= (async () => {
    try {
      const specifier = "cloudflare:workers";
      const mod = (await import(/* @vite-ignore */ specifier)) as { waitUntil?: unknown };
      return typeof mod.waitUntil === "function" ? (mod.waitUntil as WaitUntil) : null;
    } catch {
      return null;
    }
  })();
  return cached;
}
export async function backgroundSupported(): Promise<boolean> {
  return (await resolveWaitUntil()) !== null;
}
/** Registrerer arbeidet hos plattformen og returnerer det samme løftet til den som venter. */
export async function keepAlive<T>(work: Promise<T>): Promise<T> {
  const waitUntil = await resolveWaitUntil();
  try {
    waitUntil?.(work.catch(() => undefined));
  } catch {
    // Utenfor en forespørsel: arbeidet fortsetter som vanlig løfte.
  }
  return work;
}
