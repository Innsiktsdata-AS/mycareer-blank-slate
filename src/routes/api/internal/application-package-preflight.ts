// POST /api/internal/application-package-preflight
//
// Driftskontroll som kan kjøres på publisert appserver mens søknadspakken er av:
// faste, syntetiske CV- og brevdokumenter sendes gjennom appens egen dokumentklient.
//
// Sikkerhetskontrakt:
//   - POST-only (405 ellers), ingen forespørselsdata leses
//   - krever APPLICATION_PACKAGE_WORKER_SECRET i x-worker-secret (konstant tid);
//     uten konfigurert hemmelighet er endepunktet stengt (503)
//   - bruker-JWT gir ingen tilgang
//   - ingen modellkall, ingen databasekontakt
//   - svaret har bare sidetall og faste koder, aldri adresser, nøkler eller innhold
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/internal/application-package-preflight")({
  server: {
    handlers: {
      GET: async () => Response.json({ error: "method_not_allowed" }, { status: 405 }),
      POST: async ({ request }) => {
        const { handlePackagePreflight } =
          await import("@/lib/application-package/preflight.server");
        return handlePackagePreflight(request);
      },
    },
  },
});
