import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { packageAvailability } from "@/lib/application-package/package.functions";

/**
 * Serverens svar på om søknadspakken er aktivert. `enabled` er bare true når
 * serveren uttrykkelig sier det; mens svaret lastes eller ved feil gjelder
 * dagens (gamle) oppførsel.
 */
export function usePackageAvailability() {
  const { session, user } = useAuth();
  const query = useQuery({
    queryKey: ["package-availability", user?.id],
    enabled: !!session,
    queryFn: () =>
      packageAvailability({ headers: { Authorization: `Bearer ${session?.access_token ?? ""}` } }),
    retry: false,
  });
  return {
    enabled: query.data?.enabled === true,
    pending: !!session && query.isPending,
  };
}
