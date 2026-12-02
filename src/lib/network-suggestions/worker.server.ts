/* eslint-disable @typescript-eslint/no-explicit-any -- arvet kode flyttet uendret hit fra en eldre fil; typene strammes inn separat */
// Felles arbeiderkjerne for KI-aktivitetsforslag (server-only).
//
// Brukes av den planlagte ruten (/api/public/jobs/network-suggestions) og av
// start-kallet fra brukeren, slik at en bestilt kjøring starter med en gang
// uten å vente på neste planlagte runde.
//
// Kjørekontrakt:
//   - reaper først: kjøringer med utløpt lås settes i kø igjen eller feiles
//   - høyst én kjøring per kall, avsluttes alltid via finish-RPC-en
//   - hjerteslag mens modellkallet pågår
//   - returnerer aldri forslagsinnhold, kontaktdata eller nøkler

const LEASE_SECONDS = 300;
const HEARTBEAT_INTERVAL_MS = 30_000;

type LooseAdmin = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<any>;
  from: (t: string) => any;
};

export type SuggestionWorkerResult =
  | { ok: true; claimed: false; reaped: unknown }
  | { ok: true; claimed: true; status: string; count: number }
  | { ok: false; code: "server_misconfigured" | "database_error" | "worker_error" };

export async function runOneSuggestionRun(): Promise<SuggestionWorkerResult> {
  // Leverandørnøytral konfigurasjonssjekk. Arbeideren kjenner ikke motoren.
  const { isModelRuntimeConfigured } = await import("@/lib/ai-model/model.server");
  if (!(await isModelRuntimeConfigured())) return { ok: false, code: "server_misconfigured" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as unknown as LooseAdmin;

  const { data: reaped } = await admin.rpc("network_reap_stale_suggestion_runs");

  const leaseOwner = `worker:${crypto.randomUUID()}`;
  const { data: claimed, error: claimError } = await admin.rpc("network_claim_suggestion_run", {
    p_lease_owner: leaseOwner,
    p_lease_seconds: LEASE_SECONDS,
  });
  if (claimError) return { ok: false, code: "database_error" };

  const run = (claimed as any)?.run ?? null;
  if (!run) return { ok: true, claimed: false, reaped: reaped ?? null };

  const heartbeat = setInterval(() => {
    void admin.rpc("network_heartbeat_suggestion_run", {
      p_run_id: run.id,
      p_lease_owner: leaseOwner,
      p_lease_seconds: LEASE_SECONDS,
    });
  }, HEARTBEAT_INTERVAL_MS);

  try {
    const { runSuggestionJob } = await import("@/lib/network-suggestions/runner.server");
    const outcome = await runSuggestionJob({
      adminClient: admin,
      userId: run.user_id,
      scope: run.scope,
      scopeObjectId: run.scope_object_id ?? null,
      correlationId: run.correlation_id,
      focus: run.focus ?? null,
    });

    await admin.rpc("network_finish_suggestion_run", {
      p_run_id: run.id,
      p_lease_owner: leaseOwner,
      p_status: outcome.status,
      p_error_code: outcome.status === "succeeded" ? null : outcome.errorCode,
      p_model_run_id: outcome.modelRunId,
      p_model_name: outcome.modelName,
      p_items: outcome.status === "succeeded" ? outcome.items : [],
    });

    return {
      ok: true,
      claimed: true,
      status: outcome.status,
      count: outcome.status === "succeeded" ? outcome.items.length : 0,
    };
  } catch (err) {
    console.error(
      "[network-suggestions] unhandled",
      JSON.stringify({ runId: run.id, name: (err as Error)?.name ?? "Error" }),
    );
    await admin.rpc("network_finish_suggestion_run", {
      p_run_id: run.id,
      p_lease_owner: leaseOwner,
      p_status: "retry",
      p_error_code: "worker_exception",
      p_model_run_id: null,
      p_model_name: null,
      p_items: [],
    });
    return { ok: false, code: "worker_error" };
  } finally {
    clearInterval(heartbeat);
  }
}
