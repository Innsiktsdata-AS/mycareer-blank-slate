// Søknadspakkens migrasjoner, i rekkefølge. Lovable har egne 0013–0017, så
// Codex' 0013–0016 er omnummerert til 0018–0021. Hver fil starter med et låsevern
// (5 s lås / 60 s setning, med egenkontroll); resten er byte-identisk med Codex' SQL.
// Kjørt i produksjon 2. des 2026 og ligger nå i drizzle/migrations/. En senere uanvendt fil
// legges i drizzle/pending-application-package/ til den er kjørt med migrasjonsverktøyet.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const APPLICATION_PACKAGE_MIGRATIONS = [
  "0018_application_packages.sql",
  "0019_application_package_dialog.sql",
  "0020_application_package_review_headroom.sql",
  "0021_application_package_fact_selection.sql",
];

export function applicationPackageMigrationPath(file) {
  for (const dir of ["../drizzle/migrations/", "../drizzle/pending-application-package/"]) {
    const path = fileURLToPath(new URL(dir + file, import.meta.url));
    if (existsSync(path)) return path;
  }
  throw new Error(`Fant ikke migrasjonen ${file}`);
}

export function readApplicationPackageMigration(file) {
  return readFileSync(applicationPackageMigrationPath(file), "utf8");
}
