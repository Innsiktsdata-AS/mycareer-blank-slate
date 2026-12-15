// Run only under a reviewer with read access to the deploy key registry.
// No key material, IDs or account details are printed.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./migration-gate.mjs";
import { checkGrant, repositoryId } from "./machine-access.mjs";

export function verifyRegistration(grant, report, entry) {
  const [algorithm, encoded] = entry.key.split(/\s+/);
  if (
    algorithm !== "ssh-ed25519" ||
    !encoded ||
    entry.id !== grant.keyId ||
    entry.read_only !== true ||
    entry.enabled !== true
  )
    throw Error("registration");
  const checked = checkGrant("Prod", grant, sha256(algorithm + " " + encoded));
  if (
    report.principal !== checked.principal ||
    report.credentialKind !== checked.credentialKind ||
    report.grantExpiresAt !== checked.grantExpiresAt ||
    report.github !== checked.github
  )
    throw Error("binding");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [grant, report] = process.argv
      .slice(2)
      .map((path) => JSON.parse(readFileSync(path, "utf8")));
    if (!Number.isSafeInteger(grant.keyId) || grant.keyId <= 0) throw Error();
    const api = (suffix) =>
      JSON.parse(
        execFileSync(
          "gh",
          [
            "api",
            "--hostname",
            "github.com",
            "--method",
            "GET",
            "repos/Innsiktsdata-AS/mycareer-blank-slate" + suffix,
          ],
          { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 15000 },
        ),
      );
    if (api("").id !== repositoryId) throw Error();
    verifyRegistration(grant, report, api("/keys/" + grant.keyId));
    console.log("PASS registered read-only deploy key matches Prod evidence");
  } catch {
    console.error("Deploy key registration unverified. Do not sign the inventory.");
    process.exitCode = 1;
  }
}
