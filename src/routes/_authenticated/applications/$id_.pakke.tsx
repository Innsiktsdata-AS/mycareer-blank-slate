import { createFileRoute } from "@tanstack/react-router";
import { PackagePage } from "@/components/application-package/package-page";
export const Route = createFileRoute("/_authenticated/applications/$id_/pakke")({
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  return <PackagePage applicationId={id} />;
}
