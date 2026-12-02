// POST /api/public/jobs/application-package
//
// Planlagt sikkerhetsnett for søknadspakken. Brukerens egen side driver arbeidet
// (`packageAdvance`); denne jobben tar bare opp steg som ble liggende, for eksempel
// fordi brukeren lukket siden.
//
// Sikkerhetskontrakt:
//   - POST-only (405 ellers)
//   - autentiseres med den administrerte cron-hemmeligheten; bruker-JWT gir ingen tilgang
//   - gjør ingenting, og rører ikke databasen, når APPLICATION_PACKAGE_ENABLED er av
//   - saniterte svar: bare om et steg ble kjørt
import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/application-package")({
  server: {
    handlers: {
      GET: async () =>
        Response.json({ ok: false, error: { code: "method_not_allowed" } }, { status: 405 }),
      POST: async ({ request }) => {
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        if (process.env.APPLICATION_PACKAGE_ENABLED !== "true")
          return Response.json({ ok: true, worked: false, reason: "disabled" });
        try {
          const { isModelRuntimeConfigured } = await import("@/lib/ai-model/model.server");
          if (!(await isModelRuntimeConfigured()))
            return Response.json(
              { ok: false, error: { code: "model_not_configured" } },
              { status: 503 },
            );
          const { advanceAbandonedPackage } =
            await import("@/lib/application-package/advance.server");
          const result = await advanceAbandonedPackage();
          return Response.json({ ok: true, ...result });
        } catch {
          console.error("[application-package-job] step failed");
          return Response.json({ ok: false, error: { code: "worker_error" } }, { status: 500 });
        }
      },
    },
  },
});
