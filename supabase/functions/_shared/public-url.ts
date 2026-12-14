// Vern mot at serveren henter adresser den ikke skal nå (interne nett,
// metadata-tjenester, egne tjenester). Brukes før hver henting og for hvert
// videresendingssteg. Ingen Deno- eller Node-spesifikke API-er her, slik at
// reglene kan enhetstestes.

export class UnsafeUrlError extends Error {
  constructor(message = "Adressen kan ikke hentes. Lim inn annonseteksten i stedet.") {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".corp",
  ".intranet",
  ".test",
  ".invalid",
  ".example",
  ".onion",
];

export function isPrivateAddress(ip: string): boolean {
  const v = ip
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(v);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && (b === 168 || b === 0)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (v.includes(":")) {
    if (v === "::" || v === "::1") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true; // unike lokale
    if (/^fe[89ab]/.test(v)) return true; // lenkelokale
    if (v.startsWith("ff")) return true; // multikast
    if (v.startsWith("64:ff9b:") || v.startsWith("2002:")) return true; // innpakket IPv4
    const mapped = /^::ffff:(.+)$/.exec(v);
    if (mapped) {
      const tail = mapped[1] ?? "";
      if (tail.includes(".")) return isPrivateAddress(tail);
      return true; // heksadesimal IPv4-innpakking avvises uansett
    }
    return false;
  }
  return true; // ukjent format behandles som utrygt
}

/** Godtar bare vanlige offentlige nettadresser. Kaster UnsafeUrlError ellers. */
export function assertPublicHttpUrl(raw: unknown): URL {
  if (typeof raw !== "string" || raw.length > 2048) throw new UnsafeUrlError();
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new UnsafeUrlError("Ugyldig nettadresse.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError();
  if (url.username || url.password) throw new UnsafeUrlError();
  if (url.port && url.port !== "443" && url.port !== "80") throw new UnsafeUrlError();
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host.startsWith("[") || host.includes(":")) throw new UnsafeUrlError();
  if (/^[\d.]+$/.test(host)) throw new UnsafeUrlError(); // IP-adresser, aldri navn
  if (!host.includes(".")) throw new UnsafeUrlError(); // «localhost», enkeltnavn
  if (BLOCKED_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s)))
    throw new UnsafeUrlError();
  if (!/^[a-z0-9.-]+$/.test(host)) throw new UnsafeUrlError();
  return url;
}

export type ResolveHost = (hostname: string) => Promise<string[]>;

/**
 * Henter en offentlig adresse med manuell videresending. Hvert steg valideres
 * på nytt, og navnet slås opp (når `resolve` er gitt) for å avvise navn som
 * peker til interne adresser.
 */
export async function fetchPublicUrl(
  raw: unknown,
  init: { headers?: Record<string, string>; timeoutMs?: number } = {},
  opts: { maxRedirects?: number; resolve?: ResolveHost; fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const maxRedirects = opts.maxRedirects ?? 3;
  const doFetch = opts.fetchImpl ?? fetch;
  let current = assertPublicHttpUrl(raw);
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    // Job-ad intake. Apply the source policy before DNS on every hop.
    const host = current.hostname.toLowerCase().replace(/\.+$/, "");
    if (/(^|\.)(finn\.no|linkedin\.com|lnkd\.in)$/.test(host)) {
      throw new UnsafeUrlError("Bruk annonsetekst eller PDF for FINN og LinkedIn.");
    }
    if (opts.resolve) {
      const addresses = await opts.resolve(current.hostname);
      if (addresses.length === 0 || addresses.some(isPrivateAddress)) throw new UnsafeUrlError();
    }
    const res = await doFetch(current.toString(), {
      method: "GET",
      headers: init.headers ?? {},
      redirect: "manual",
      signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
    });
    if (res.status < 300 || res.status >= 400) return res;
    const location = res.headers.get("location");
    await res.body?.cancel().catch(() => undefined);
    if (!location) throw new UnsafeUrlError();
    current = assertPublicHttpUrl(new URL(location, current).toString());
  }
  throw new UnsafeUrlError("For mange videresendinger.");
}
