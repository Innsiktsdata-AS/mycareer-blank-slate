import { buildPackageDocx } from "./docx";
import { renderPackageLayout, rendererConfigured } from "./export.server";
import { backgroundSupported } from "./background.server";
import { workerSecretMatches } from "./worker-secret.server";
import type { PackageBlock } from "./contract";

const block = (id: string, section: PackageBlock["section"], text: string): PackageBlock => ({
  id,
  section,
  text,
  factIds: [],
  requirementIds: [],
  locked: false,
});
const SYNTHETIC = {
  language: "no" as const,
  linkedin: { choice: "none" as const, url: null },
  contact: {
    name: "Syntetisk Testperson",
    email: "test@example.invalid",
    phone: null,
    location: "Oslo",
  },
};
const DOCUMENTS = {
  cv: [
    block("b1", "headline", "Syntetisk prøve-CV"),
    block("b2", "summary", "Syntetisk testtekst uten personopplysninger."),
    block("b3", "experience", "Rådgiver, Eksempel AS, 2020–2024\nLedet et syntetisk prosjekt."),
    block("b4", "education", "Master, Eksempeluniversitetet, 2018"),
  ],
  letter: [
    block(
      "b1",
      "letter",
      "Hei,\nDette er et syntetisk søknadsbrev for layoutkontroll.\nIngen ekte opplysninger.",
    ),
  ],
};
type DocumentResult = { ok: true; pages: number } | { ok: false; code: string };
const KNOWN = new Set([
  "package_renderer_not_configured",
  "package_renderer_unavailable",
  "package_layout_unknown",
]);
/**
 * Driftskontroll uten modellkall og uten databasekontakt: faste, syntetiske dokumenter
 * sendes gjennom appens egen dokumentklient. Svaret inneholder bare sidetall og
 * faste feilkoder, aldri adresser, hemmeligheter eller dokumentinnhold.
 */
export async function runPackagePreflight() {
  const render = async (kind: "cv" | "letter"): Promise<DocumentResult> => {
    try {
      return {
        ok: true,
        pages: await renderPackageLayout(buildPackageDocx(SYNTHETIC, DOCUMENTS[kind], kind)),
      };
    } catch (e) {
      const code =
        e instanceof Error && KNOWN.has(e.message) ? e.message : "package_renderer_unavailable";
      return { ok: false, code };
    }
  };
  const cv = await render("cv");
  const letter = await render("letter");
  return {
    ok: cv.ok && letter.ok,
    rendererConfigured: rendererConfigured(),
    cv,
    letter,
    backgroundSupported: await backgroundSupported(),
    packageEnabled: process.env.APPLICATION_PACKAGE_ENABLED === "true",
    previewMode: process.env.APPLICATION_PACKAGE_PREVIEW_MODE === "true",
  };
}
/**
 * Eksplisitt måling av hvor lenge en åpen, ikke-strømmet forespørsel får leve på
 * appserveren. Fast varighet, ingen dokumenttjeneste, ingen modellkall, ingen database.
 */
export const HOLD_MODE = "hold135";
export const HOLD_MS = 135_000;
const noStore = { "cache-control": "no-store" };
/** Hemmeligheten kontrolleres før alt annet; uten konfigurert hemmelighet er kontrollen stengt. */
export async function handlePackagePreflight(request: Request): Promise<Response> {
  const expected = process.env.APPLICATION_PACKAGE_WORKER_SECRET;
  if (!expected)
    return Response.json({ error: "preflight_not_configured" }, { status: 503, headers: noStore });
  if (!workerSecretMatches(request.headers.get("x-worker-secret"), expected))
    return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const mode = new URL(request.url).searchParams.get("mode");
  if (mode === HOLD_MODE) {
    const started = Date.now();
    await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
    return Response.json(
      { ok: true, mode: HOLD_MODE, heldMs: Date.now() - started },
      { status: 200, headers: noStore },
    );
  }
  if (mode !== null)
    return Response.json({ error: "unknown_mode" }, { status: 400, headers: noStore });
  const result = await runPackagePreflight();
  return Response.json(result, { status: result.ok ? 200 : 502, headers: noStore });
}
