// POST /api/public/jobs/network-suggestions
//
// Bakgrunnsarbeider for KI-aktivitetsforslag i Nettverksarbeid.
//
// Sikkerhetskontrakt:
//   - POST-only (405 ellers)
//   - egen worker-hemmelighet i x-worker-secret, konstant-tid-sammenligning
//   - bruker-JWT gir ingen tilgang
//   - saniterte svar: ingen forslagsinnhold, kontaktdata eller nøkler
//
// Kjørekontrakt (kjernen ligger i src/lib/network-suggestions/worker.server.ts):
//   - planlagt hvert 15. minutt som sikkerhetsnett; en bestilt kjøring startes
//     ellers med en gang av brukerens start-kall
//   - én kjøring per forespørsel, avsluttes alltid via finish-RPC-en

import { createFileRoute } from "@tanstack/react-router";

function fail(status: number, code: string) {
  return Response.json({ ok: false, error: { code } }, { status });
}

function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = new TextEncoder().encode(provided);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export const Route = createFileRoute("/api/public/jobs/network-suggestions")({
  server: {
    handlers: {
      GET: async () => fail(405, "method_not_allowed"),
      POST: async ({ request }) => {
        const expected = process.env["NETWORK_SUGGESTIONS_WORKER_SECRET"];
        if (!expected) return fail(500, "server_misconfigured");
        if (!secretMatches(request.headers.get("x-worker-secret"), expected)) {
          return fail(401, "unauthorized");
        }
        const { runOneSuggestionRun } = await import("@/lib/network-suggestions/worker.server");
        const result = await runOneSuggestionRun();
        if (!result.ok) return fail(500, result.code);
        return Response.json(result);
      },
    },
  },
});
