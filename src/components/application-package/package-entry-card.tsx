import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { packageAvailability } from "@/lib/application-package/package.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
export function PackageEntryCard({ applicationId }: { applicationId: string }) {
  const { session, user } = useAuth();
  const query = useQuery({
    queryKey: ["package-availability", user?.id],
    enabled: !!session,
    queryFn: () =>
      packageAvailability({ headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } }),
    retry: false,
  });
  if (!query.data?.enabled) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>CV og søknad til denne jobben</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted-foreground">
          Se hvilke erfaringer og kvalifikasjoner som passer. Gi egne innspill, vurder utkastene og
          godkjenn dokumentene før du laster dem ned.
        </p>
        <Button asChild>
          <Link to="/applications/$id/pakke" params={{ id: applicationId }}>
            Åpne søknadspakken
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
