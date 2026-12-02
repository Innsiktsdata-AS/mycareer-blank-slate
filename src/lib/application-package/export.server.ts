import type { PackageDb, PackageRow } from "./storage-types";
import { digest } from "./hash.server";
import { buildPackageDocx, DOCX_TEMPLATE_VERSION } from "./docx";
import type { PackageBlock, PackageIntake, PackageDocumentVersion, PackageIssue } from "./contract";
export function rendererConfigured() {
  return (
    !!process.env.APPLICATION_PACKAGE_RENDERER_URL &&
    !!process.env.APPLICATION_PACKAGE_RENDERER_SECRET
  );
}
/** Fixed, authenticated renderer service works from the app's Cloudflare runtime. */
export async function renderPackageLayout(bytes: Uint8Array): Promise<number> {
  if (!rendererConfigured()) throw new Error("package_renderer_not_configured");
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(bytes).digest("hex");
  const response = await fetch(process.env.APPLICATION_PACKAGE_RENDERER_URL!, {
    method: "POST",
    // Følger aldri omdirigering. Cloudflare-runtimen avviser redirect: "error"; "manual" gir
    // et 3xx-svar som stoppes av response.ok under.
    redirect: "manual",
    signal: AbortSignal.timeout(60000),
    headers: {
      "content-type": "application/json",
      "x-renderer-secret": process.env.APPLICATION_PACKAGE_RENDERER_SECRET!,
    },
    body: JSON.stringify({ docx: Buffer.from(bytes).toString("base64"), sha256: hash }),
  });
  if (!response.ok) throw new Error("package_renderer_unavailable");
  const data = (await response.json()) as { sha256: string; pageCount: number };
  if (
    data.sha256 !== hash ||
    !Number.isSafeInteger(data.pageCount) ||
    data.pageCount < 1 ||
    data.pageCount > 100
  )
    throw new Error("package_layout_unknown");
  return data.pageCount;
}
export async function checkPackageLayout(
  intake: PackageIntake,
  blocks: PackageBlock[],
  kind: "cv" | "letter",
) {
  const issues: PackageIssue[] = [];
  let pages: number | null = null;
  try {
    pages = await renderPackageLayout(buildPackageDocx(intake, blocks, kind));
    if (pages > (kind === "cv" ? 2 : 1))
      issues.push({
        code: "layout_too_long",
        message: `Dokumentet er ${pages} sider. Kort ned teksten til ${kind === "cv" ? "to sider" : "én side"} før godkjenning.`,
        blocking: true,
      });
  } catch {
    issues.push({
      code: "layout_unverified",
      message: "Word-layout kan ikke kontrolleres i dette miljøet ennå.",
      blocking: true,
    });
  }
  return {
    layoutVerified: pages !== null,
    layoutPages: pages,
    templateVersion: DOCX_TEMPLATE_VERSION,
    layoutIssues: issues,
  };
}
export async function exportPackageDocx(db: PackageDb, p: PackageRow, doc: PackageDocumentVersion) {
  const { data, error } = await db
    .from("application_package_revisions")
    .select("snapshot")
    .eq("package_id", p.id)
    .eq("user_id", p.user_id)
    .eq("revision", doc.revision)
    .single();
  if (error || !data) throw new Error("package_basis_not_found");
  const intake = data.snapshot.intake as PackageIntake;
  const { data: artifact, error: artifactError } = await db
    .from("application_package_artifacts")
    .select("metadata,approved_hash")
    .eq("package_id", p.id)
    .eq("user_id", p.user_id)
    .eq("document_id", doc.documentId)
    .eq("content_hash", doc.contentHash)
    .single();
  if (artifactError || artifact?.approved_hash !== doc.contentHash)
    throw new Error("package_document_approval_required");
  const body = {
    revision: doc.revision,
    kind: doc.kind,
    blocks: doc.blocks,
    intake,
    ...(artifact.metadata.contentNonce ? { contentNonce: artifact.metadata.contentNonce } : {}),
  };
  if (digest(body) !== doc.contentHash) throw new Error("package_document_integrity_failed");
  const bytes = buildPackageDocx(intake, doc.blocks, doc.kind);
  const pages = await renderPackageLayout(bytes);
  if (pages > (doc.kind === "cv" ? 2 : 1)) throw new Error("package_layout_too_long");
  const safe = (s: string) =>
    s
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}_-]+/gu, "_")
      .slice(0, 70);
  return {
    fileName: `${doc.kind === "cv" ? "CV" : "Soknadsbrev"}_${safe(intake.contact.name)}_v${doc.version}_${intake.language.toUpperCase()}.docx`,
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    base64: Buffer.from(bytes).toString("base64"),
    pageCount: pages,
    contentHash: doc.contentHash,
  };
}
