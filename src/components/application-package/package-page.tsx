import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import {
  packageAdvance,
  packageAvailability,
  packageCommand,
} from "@/lib/application-package/package.functions";
import type { ApplicationPackageView, PackageCommand } from "@/lib/application-package/contract";
import { ApplicationPackageWorkspace } from "@/components/application-package/package-workspace";
import { Alert, AlertDescription } from "@/components/ui/alert";
export function PackagePage({
  applicationId,
  initialLanguage,
}: {
  applicationId?: string;
  initialLanguage?: "no" | "en";
}) {
  const id = applicationId;
  const { session, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const headers = { Authorization: `Bearer ${session?.access_token ?? ""}` };
  const seed = useQuery({
    queryKey: ["package-seed", id, user?.id],
    enabled: !!session,
    queryFn: async () => {
      const [profile, ad] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name,display_name,email,phone,target_city")
          .eq("id", user!.id)
          .maybeSingle(),
        id
          ? supabase.from("job_ads").select("raw_text").eq("application_id", id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      return {
        profile: profile.error ? null : profile.data,
        adText: ad.error ? undefined : (ad.data?.raw_text ?? undefined),
      };
    },
  });
  const available = useQuery({
    queryKey: ["package-availability", user?.id],
    enabled: !!session,
    queryFn: () => packageAvailability({ headers }),
    retry: false,
  });
  const query = useQuery({
    queryKey: ["application-package", id, user?.id],
    enabled: !!session && available.data?.enabled === true,
    queryFn: async () => {
      const result = await packageCommand({
        headers,
        data: id
          ? { command: "createOrResumePackage", applicationId: id }
          : { command: "createOrResumeGeneralPackage" },
      });
      if ("export" in result) throw new Error("Uventet eksportsvar.");
      return result as ApplicationPackageView;
    },
    refetchInterval: (q) => (q.state.data?.status === "running" ? 4000 : false),
    refetchIntervalInBackground: true,
    retry: false,
  });
  // Siden driver arbeidet selv: ett steg per kall, og kallet holdes åpent til steget
  // er ferdig. Planlagt jobb tar opp steg som blir liggende hvis siden lukkes.
  const advancing = useRef(false);
  const packageId = query.data?.id;
  const waitingForWork = query.data?.status === "running" && !!query.data.activeRun;
  const polledAt = query.dataUpdatedAt;
  const token = session?.access_token;
  const refetchPackage = query.refetch;
  useEffect(() => {
    if (!waitingForWork || !packageId || !token || advancing.current) return;
    advancing.current = true;
    void packageAdvance({ headers: { Authorization: `Bearer ${token}` }, data: { packageId } })
      .then((r) => (r.worked ? refetchPackage() : undefined))
      .catch(() => undefined)
      .finally(() => {
        advancing.current = false;
      });
  }, [waitingForWork, packageId, token, polledAt, refetchPackage]);
  async function onCommand(command: PackageCommand) {
    setBusy(true);
    setError(null);
    try {
      const result = await packageCommand({ headers, data: command });
      if ("export" in result) {
        const e = result.export;
        const bytes = Uint8Array.from(atob(e.base64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: e.mimeType }));
        const a = document.createElement("a");
        a.href = url;
        a.download = e.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      await query.refetch();
    } catch (e) {
      const message =
        e instanceof Error && e.message.includes("package_dialog_accept_required")
          ? "Gjennomgangen er ikke ferdig: Noen svar mangler et valgt forslag. Under «Fullfør» ser du hvilke svar som gjenstår."
          : e instanceof Error && e.message.includes("package_dialog_confirm_facts_first")
            ? "Nye profilopplysninger venter på ditt valg. Under «Fullfør» kan du lese, godkjenne, redigere eller avvise dem."
            : e instanceof Error && e.message.includes("package_required_answer")
              ? "Et obligatorisk spørsmål mangler svar. Under «Fullfør» ser du hvilket spørsmål det gjelder."
              : e instanceof Error && e.message.includes("version_conflict")
                ? "Grunnlaget ble oppdatert. Siden er hentet på nytt; se gjennom før du lagrer igjen."
                : e instanceof Error && e.message.includes("layout_too_long")
                  ? "Dokumentet er for langt. Kort ned teksten før du laster ned."
                  : "Handlingen ble ikke fullført. Teksten din er bevart; kontroller valgene og prøv igjen.";
      setError(message);
      await query.refetch();
      throw new Error(message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-5xl p-4">
      {available.data?.previewMode && (
        <Alert className="my-3">
          <AlertDescription>
            <strong>Privat testkopi.</strong> Endringer og dokumenter lagres bare i denne testen.
          </AlertDescription>
        </Alert>
      )}
      {id ? (
        <Link to="/applications/$id" params={{ id }} className="text-sm underline">
          Tilbake til søknaden
        </Link>
      ) : (
        <p className="text-sm text-muted-foreground">
          Generell CV fra din godkjente karriereprofil
        </p>
      )}
      {error && query.data?.phase !== 1 && (
        <Alert variant="destructive" className="my-3">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {available.data?.enabled === false ? (
        <p className="py-6">Søknadspakken er ikke aktivert i dette miljøet ennå.</p>
      ) : query.error || available.error ? (
        <p role="alert" className="py-6">
          Søknadspakken kunne ikke hentes. Kontroller innloggingen og prøv igjen.
        </p>
      ) : query.data && seed.isFetched ? (
        <ApplicationPackageWorkspace
          state={query.data}
          initialLanguage={initialLanguage}
          busy={busy || query.data.status === "running"}
          onCommand={onCommand}
          initialAdText={seed.data?.adText}
          initialContact={{
            name:
              seed.data?.profile?.full_name ??
              seed.data?.profile?.display_name ??
              user?.user_metadata?.full_name ??
              "",
            email: seed.data?.profile?.email ?? user?.email ?? null,
            phone: seed.data?.profile?.phone ?? null,
            location: seed.data?.profile?.target_city ?? null,
          }}
        />
      ) : (
        <p role="status" className="py-6">
          Henter søknadspakken …
        </p>
      )}
    </main>
  );
}
