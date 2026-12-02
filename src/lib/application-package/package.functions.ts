import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { packageCommandSchema } from "./contract";
export const packageAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({
    enabled: process.env.APPLICATION_PACKAGE_ENABLED === "true",
    previewMode: process.env.APPLICATION_PACKAGE_PREVIEW_MODE === "true",
  }));
export const packageCommand = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => packageCommandSchema.parse(input))
  .handler(async ({ data, context }) => {
    if (process.env.APPLICATION_PACKAGE_ENABLED !== "true")
      throw new Error("Søknadspakken er ikke aktivert i dette miljøet.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { executePackageCommand } = await import("./service.server");
    const result = await executePackageCommand(supabaseAdmin, context.userId, data);
    // Den faste arbeideren på Prod behandler køen uavhengig av brukerens nettleser.
    return result;
  });
