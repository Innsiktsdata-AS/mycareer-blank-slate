// Read-only source snapshots -> isolated local preview. Never connects to production.
import { readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
const folder = process.env.KARRIERENMIN_OWN_TEST_DIR;
if (!folder) throw new Error("private_snapshot_directory_required");
const runtimeFile = process.env.KARRIERENMIN_LOCAL_RUNTIME;
if (!runtimeFile) throw new Error("private_local_runtime_required");
const runtime = JSON.parse(readFileSync(runtimeFile, "utf8"));
if (runtime.API_URL !== "http://127.0.0.1:55321")
  throw new Error("isolated_local_runtime_required");
const snapshot = JSON.parse(readFileSync(folder + "/own-profile-snapshot.json", "utf8"));
const jobs = JSON.parse(readFileSync(folder + "/own-job-snapshot.json", "utf8"));
if (
  snapshot.sourceProject !== "4cf3d398-92d8-4618-910c-9be52ac97cf5" ||
  snapshot.profile.id !== snapshot.sourceUserId
)
  throw new Error("source_identity_mismatch");
const userId = snapshot.sourceUserId;
for (const rows of [
  snapshot.atoms,
  snapshot.approvals,
  snapshot.sources,
  snapshot.sourceDocuments,
  jobs.map((x) => x.application),
])
  if (rows.some((r) => r.user_id !== userId)) throw new Error("foreign_user_in_snapshot");
const manifestPath = folder + "/preview-manifest.json";
if (existsSync(manifestPath)) {
  const old = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (old.prepared && old.localUserId === userId) {
    console.log("Preview data already prepared; existing test edits retained.");
    process.exit(0);
  }
}
const db = createClient(runtime.API_URL, runtime.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const { data: existing } = await db.auth.admin.getUserById(userId);
let password;
if (existing.user) {
  if (existing.user.user_metadata?.origin !== "karrierenmin_private_copy")
    throw new Error("local_identity_already_exists_without_preview_marker");
} else {
  password = "LocalPreview-" + randomUUID() + "!";
  const { data, error } = await db.auth.admin.createUser({
    id: userId,
    email: snapshot.profile.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: snapshot.profile.full_name, origin: "karrierenmin_private_copy" },
  });
  if (error || data.user.id !== userId) throw new Error("local_auth_creation_failed");
}
const tables = [
  "profiles",
  "career_atoms",
  "atom_enrichment_proposals",
  "career_atom_sources",
  "documents",
  "applications",
  "job_ads",
];
const columns = JSON.parse(
  execFileSync(
    "docker",
    [
      "exec",
      "supabase_db_karrierenmin-soknadspakke-2026-11-23",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-X",
      "-Atc",
      "SELECT jsonb_object_agg(table_name,cols) FROM (SELECT table_name,jsonb_agg(column_name) cols FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('profiles','career_atoms','atom_enrichment_proposals','career_atom_sources','documents','applications','job_ads') AND is_generated='NEVER' GROUP BY table_name) q;",
    ],
    { encoding: "utf8" },
  ),
);
async function save(table, rows) {
  if (!tables.includes(table)) throw new Error("unapproved_table");
  if (!rows.length) return;
  const fields = new Set(columns[table]);
  const filtered = rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([k]) => fields.has(k))),
  );
  const { error } = await db
    .from(table)
    .upsert(filtered, { onConflict: "id", defaultToNull: false });
  if (error) throw new Error("local_copy_failed:" + table + ":" + error.code);
}
await save("profiles", [{ ...snapshot.profile, onboarding_completed: true }]);
await save("documents", snapshot.sourceDocuments);
await save("career_atoms", snapshot.atoms);
await save("atom_enrichment_proposals", snapshot.approvals);
await save("career_atom_sources", snapshot.sources);
await save(
  "applications",
  jobs.map((x) => x.application),
);
await save(
  "job_ads",
  jobs.map((x) => x.ad),
);
const selected = process.env.KARRIERENMIN_TEST_APPLICATION_ID ?? jobs[0]?.application.id;
if (!jobs.some((x) => x.application.id === selected)) throw new Error("selected_job_not_owned");
writeFileSync(
  manifestPath,
  JSON.stringify(
    {
      prepared: true,
      sourceUserId: userId,
      localUserId: userId,
      localEmail: snapshot.profile.email,
      selectedApplicationId: selected,
      applicationIds: jobs.map((x) => x.application.id),
      atomsCopied: snapshot.atoms.length,
      sourceFilesCopied: 0,
      copiedAt: new Date().toISOString(),
      appUrl: `http://127.0.0.1:55340/applications/${selected}/pakke`,
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
chmodSync(manifestPath, 0o600);
if (password)
  writeFileSync(
    folder + "/local-preview-credentials.json",
    JSON.stringify({ userId, email: snapshot.profile.email, password }),
    { mode: 0o600 },
  );
console.log(
  "PASS: own profile and owned ads copied to local preview; no production writes or AI calls.",
);
