/**
 * Server-leser for brukerens godkjente fakta. Leser med brukerens egen
 * sesjon (RLS), så andre brukeres data kan aldri følge med. Leser aldri
 * kildetekst — bare godkjente oppføringer og metadata.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { selectApprovedFacts } from "./approved-facts";
import { readApprovedCareerRows } from "./approved-context.server";

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const filterSchema = z.object({
  roleId: z.string().uuid().nullable().optional(),
  from: iso.nullable().optional(),
  to: iso.nullable().optional(),
});

export const getApprovedCareerFacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => filterSchema.parse(input ?? {}))
  .handler(async ({ data, context }) => {
    const { atoms, approved, sources } = await readApprovedCareerRows(
      context.supabase,
      context.userId,
    );
    return selectApprovedFacts(atoms, approved, sources, {
      roleId: data.roleId ?? null,
      from: data.from ?? null,
      to: data.to ?? null,
    });
  });
