import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { PackagePage } from "@/components/application-package/package-page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
const cvBuilderSearchSchema = z.object({
  type: z.enum(["general", "tailored"]).optional(),
  lang: z.enum(["no", "en"]).optional(),
  translate: z.boolean().optional(),
  applicationId: z.string().uuid().optional(),
});
export const Route = createFileRoute("/_authenticated/cv-builder/")({
  validateSearch: cvBuilderSearchSchema,
  component: CvBuilderPage,
});
function CvBuilderPage() {
  const search = Route.useSearch();
  const { user } = useAuth();
  const [selected, setSelected] = useState(search.applicationId ?? "");
  const applications = useQuery({
    queryKey: ["cv-package-applications", user?.id],
    enabled: !!user && search.type === "tailored" && !search.applicationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("applications")
        .select("id,company_name,role_title")
        .eq("user_id", user!.id)
        .order("updated_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
  if (search.type === "general")
    return <PackagePage key={`general-${search.lang ?? "saved"}`} initialLanguage={search.lang} />;
  if (search.type === "tailored" && search.applicationId)
    return (
      <PackagePage
        key={search.applicationId}
        applicationId={search.applicationId}
        initialLanguage={search.lang}
      />
    );
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-6">
      <h1 className="text-2xl font-semibold">
        {search.type === "tailored" ? "Still­ingstilpasset CV" : "Lag en CV"}
      </h1>
      <p className="text-muted-foreground">
        Bruk erfaringene, resultatene og kvalifikasjonene i karriereprofilen din. Du gir egne
        innspill og godkjenner den ferdige dokumentversjonen.
      </p>
      {search.type === "tailored" ? (
        <Card>
          <CardHeader>
            <CardTitle>Hvilken stilling søker du?</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Label htmlFor="cv-application">Velg blant de siste 50 søknadene dine</Label>
            <select
              id="cv-application"
              className="w-full rounded border bg-background p-2"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Velg stilling</option>
              {applications.data?.map(
                (a: { id: string; company_name: string; role_title: string | null }) => (
                  <option key={a.id} value={a.id}>
                    {a.company_name} · {a.role_title ?? "Stillingen din"}
                  </option>
                ),
              )}
            </select>
            {applications.error && <p role="alert">Kunne ikke hente stillingene.</p>}
            <Button asChild disabled={!selected}>
              {selected ? (
                <Link to="/applications/$id/pakke" params={{ id: selected }}>
                  Fortsett med denne stillingen
                </Link>
              ) : (
                <span>Velg en stilling først</span>
              )}
            </Button>
            <p className="text-sm">
              <Link to="/applications/new" className="underline">
                Legg til en ny stilling
              </Link>
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/cv-builder" search={{ type: "general" }}>
              Lag generell CV
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/cv-builder" search={{ type: "tailored" }}>
              Lag stillingstilpasset CV
            </Link>
          </Button>
        </div>
      )}
    </main>
  );
}
