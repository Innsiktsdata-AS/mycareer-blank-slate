import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
export const Route = createFileRoute("/api/internal/application-package-worker")({
  server: {
    handlers: {
      GET: async () => Response.json({ error: "method_not_allowed" }, { status: 405 }),
      POST: async ({ request }) => {
        const expected = process.env.APPLICATION_PACKAGE_WORKER_SECRET;
        if (!expected || process.env.APPLICATION_PACKAGE_ENABLED !== "true")
          return Response.json({ error: "worker_not_configured" }, { status: 503 });
        const { workerSecretMatches } =
          await import("@/lib/application-package/worker-secret.server");
        if (!workerSecretMatches(request.headers.get("x-worker-secret"), expected))
          return Response.json({ error: "unauthorized" }, { status: 401 });
        let packageId: string | undefined;
        try {
          const body = await request.text();
          if (body.length > 1024) throw new Error();
          packageId = z
            .object({ packageId: z.string().uuid().optional() })
            .strict()
            .parse(body ? JSON.parse(body) : {}).packageId;
        } catch {
          return Response.json({ error: "invalid_body" }, { status: 400 });
        }
        try {
          const { isModelRuntimeConfigured } = await import("@/lib/ai-model/model.server");
          if (!(await isModelRuntimeConfigured()))
            return Response.json({ error: "model_not_configured" }, { status: 503 });
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { runPackageStep } = await import("@/lib/application-package/worker.server");
          // Forespørselen holdes åpen til steget er ferdig. Ingen videre-kall til egen adresse.
          const { keepAlive } = await import("@/lib/application-package/background.server");
          const result = await keepAlive(runPackageStep(supabaseAdmin, { packageId }));
          return Response.json(result, { headers: { "cache-control": "no-store" } });
        } catch {
          return Response.json({ error: "worker_failed" }, { status: 500 });
        }
      },
    },
  },
});
