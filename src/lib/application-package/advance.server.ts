import { keepAlive } from "./background.server";
/** Ett steg for én brukers pakke. Returnerer bare om noe ble gjort, aldri innhold. */
export async function advanceOwnPackage(userId: string, packageId: string) {
  const { isModelRuntimeConfigured } = await import("@/lib/ai-model/model.server");
  if (!(await isModelRuntimeConfigured())) return { worked: false };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { runPackageStep } = await import("./worker.server");
  try {
    const result = await keepAlive(runPackageStep(supabaseAdmin, { packageId, userId }));
    return { worked: result.worked === true };
  } catch {
    return { worked: false };
  }
}
/**
 * Sikkerhetsnett for planlagt jobb: tar bare arbeid ingen holder på, det vil si køet
 * arbeid som har ventet en stund, eller arbeid der leasen er utløpt.
 */
export async function advanceAbandonedPackage(queuedGraceSeconds = 120) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { runPackageStep } = await import("./worker.server");
  const now = new Date();
  const waitedSince = new Date(now.getTime() - queuedGraceSeconds * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from("application_package_runs")
    .select("package_id")
    .or(
      `and(status.eq.queued,updated_at.lt.${waitedSince}),and(status.eq.running,lease_until.lt.${now.toISOString()})`,
    )
    .order("created_at")
    .limit(1);
  if (error) throw new Error("package_worker_lookup_failed");
  const packageId = data?.[0]?.package_id as string | undefined;
  if (!packageId) return { worked: false };
  const result = await keepAlive(runPackageStep(supabaseAdmin, { packageId }));
  return { worked: result.worked === true };
}
