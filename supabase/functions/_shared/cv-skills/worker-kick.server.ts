/**
 * Vekkesignal til bakgrunnsarbeideren for CV-analyse.
 *
 * Kallet skal ikke avbrytes: arbeideren tar lås og kjører et tidsbudsjett med
 * flere steg. Et kort avbrudd (f.eks. 1,5 s) rakk å kansellere hele slicen, og
 * jobben ble stående i kø uten fremdrift. Her holdes kallet i live uten at den
 * som sender signalet må vente på svaret.
 */
const inflight = new Set<Promise<unknown>>();

// Arbeiderhemmeligheten sendes bare til appens egne adresser. Vertsnavnet i en
// innkommende forespørsel kan styres av den som kaller, så det brukes bare når
// det står på listen; ellers går signalet til hovedadressen.
const CANONICAL_ORIGIN = "https://karrierenmin.no";
const TRUSTED_HOSTS = new Set([
  "karrierenmin.no",
  "www.karrierenmin.no",
  "karrierenmin.lovable.app",
]);
const PROJECT_HOST =
  /^(?:id-preview--|preview--)?4cf3d398-92d8-4618-910c-9be52ac97cf5\.(?:lovable\.app|lovableproject\.com)$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function trustedWorkerOrigin(requestUrl: string | URL): string {
  let url: URL;
  try {
    url = new URL(String(requestUrl));
  } catch {
    return CANONICAL_ORIGIN;
  }
  const host = url.hostname.toLowerCase();
  if (
    process.env.NODE_ENV === "development" &&
    LOCAL_HOSTS.has(host) &&
    (url.protocol === "http:" || url.protocol === "https:")
  ) {
    return url.origin; // egen maskin under utvikling
  }
  if (url.protocol !== "https:" || url.port) return CANONICAL_ORIGIN;
  if (TRUSTED_HOSTS.has(host) || PROJECT_HOST.test(host)) return `https://${host}`;
  return CANONICAL_ORIGIN;
}

export function kickAtomizationWorker(args: {
  baseUrl: string | URL;
  secret: string;
  jobId: string;
}): void {
  const url = new URL("/api/public/cv/atomization-worker", trustedWorkerOrigin(args.baseUrl));
  const work = fetch(url, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", "x-cv-worker-secret": args.secret },
    body: JSON.stringify({ jobId: args.jobId }),
  })
    .then(async (res) => {
      // Les og forkast kroppen slik at forbindelsen lukkes ryddig.
      await res.text().catch(() => "");
    })
    .catch(() => {
      // Reaperen henter jobben tilbake i kø ved neste kall.
    });

  const tracked = work.finally(() => inflight.delete(tracked));
  inflight.add(tracked);

  const runtime = globalThis as {
    EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void };
  };
  if (typeof runtime.EdgeRuntime?.waitUntil === "function") {
    runtime.EdgeRuntime.waitUntil(tracked);
  }
}
