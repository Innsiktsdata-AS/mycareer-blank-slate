import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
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
    // Arbeidet startes ikke herfra. Siden kaller `packageAdvance` og holder den
    // forespørselen åpen til steget er ferdig; planlagt jobb er sikkerhetsnett.
    return result;
  });
/**
 * Kjører ett steg for brukerens egen pakke. Forespørselen holdes åpen til steget er
 * ferdig, så arbeidet ikke avhenger av bakgrunnskjøring etter svaret. Kravet (claim)
 * er avgrenset til både pakke og bruker, og lease/fence i databasen hindrer dobbeltkjøring.
 */
export const packageAdvance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ packageId: z.string().uuid() }).strict().parse(input),
  )
  .handler(async ({ data, context }) => {
    if (process.env.APPLICATION_PACKAGE_ENABLED !== "true")
      throw new Error("Søknadspakken er ikke aktivert i dette miljøet.");
    const { advanceOwnPackage } = await import("./advance.server");
    return advanceOwnPackage(context.userId, data.packageId);
  });
