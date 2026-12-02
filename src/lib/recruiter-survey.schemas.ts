import { z } from "zod";

// Admin kan bare endre feltene adminsiden faktisk har brytere for. Alt annet
// (spørsmålstekst, svarinnhold, koblinger, id-er) avvises.
const nonEmpty = (o: Record<string, unknown>) => Object.values(o).some((v) => v !== undefined);

export const questionUpdateSchema = z.object({
  id: z.string().uuid(),
  patch: z
    .object({
      is_active: z.boolean(),
      is_public_result_enabled: z.boolean(),
      is_full_result_enabled: z.boolean(),
      visibility_level: z.enum(["hidden", "full_only", "public"]),
      sort_order: z.number().int().min(0).max(100_000),
    })
    .partial()
    .strict()
    .refine(nonEmpty, "Ingen endring oppgitt"),
});

export const answerUpdateSchema = z.object({
  id: z.string().uuid(),
  patch: z
    .object({
      is_public_quote_approved: z.boolean(),
      is_full_quote_approved: z.boolean(),
      is_flagged: z.boolean(),
      admin_note: z.string().max(2000).nullable(),
    })
    .partial()
    .strict()
    .refine(nonEmpty, "Ingen endring oppgitt"),
});
