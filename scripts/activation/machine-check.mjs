import assert from "node:assert/strict";
import { checkGrant, gitArgs, profileEnv, repositoryId, sshCommand } from "./machine-access.mjs";
const base = { repositoryId, expiresAt: Date.now() + 300000, credentialSha256: "a".repeat(64) };
const prod = {
  ...base,
  role: "Prod",
  kind: "deploy-key",
  keyId: 1,
  enabled: true,
  read_only: true,
};
const worker = {
  ...base,
  role: "Worker",
  kind: "fine-grained",
  repositoryCount: 1,
  accountId: 1,
  permissions: { contents: "write", metadata: "read" },
};
for (const g of [prod, worker]) {
  const role = g.role;
  assert.equal(
    checkGrant(role, g, base.credentialSha256).github,
    role === "Prod" ? "read" : "write",
  );
  for (const diff of [
    { repositoryId: 0 },
    { expiresAt: 1 },
    { credentialSha256: "b".repeat(64) },
    { kind: "personal" },
    { role: "other" },
  ]) {
    assert.throws(() => checkGrant(role, { ...g, ...diff }, base.credentialSha256));
  }
}
for (const diff of [{ read_only: false }, { enabled: false }, { keyId: 0 }])
  assert.throws(() => checkGrant("Prod", { ...prod, ...diff }, base.credentialSha256));
for (const diff of [
  { repositoryCount: 2 },
  { permissions: { contents: "write", administration: "write" } },
  { permissions: { contents: "read" } },
])
  assert.throws(() => checkGrant("Worker", { ...worker, ...diff }, base.credentialSha256));
const ssh = sshCommand("/tmp/synthetic");
for (const required of [
  "-F /dev/null",
  "IdentityAgent=none",
  "IdentitiesOnly=yes",
  "StrictHostKeyChecking=yes",
])
  assert(ssh.includes(required));
assert.throws(() => sshCommand("/tmp/not valid"));
assert(!gitArgs("Prod", "verify").join(" ").includes("gh auth"));
assert(gitArgs("Prod", "verify").join(" ").includes("git@github.com:Innsiktsdata-AS/"));
const env = profileEnv("/profile", "/home", "/bin");
for (const key of [
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "SSH_AUTH_SOCK",
  "KM_PROD_MIGRATION_URL",
  "LOVABLE_CRON_SECRET",
])
  assert(!(key in env));
for (const role of ["Worker", "Prod"])
  assert(gitArgs(role, "verify").includes("credential.helper="));
assert.throws(() => gitArgs("Prod", "push", "codex/demo"));
assert.throws(() => gitArgs("Worker", "push", "main"));
assert.throws(() => gitArgs("Prod", "fetch"));
assert.equal(gitArgs("Worker", "push", "codex/demo").at(-1), "HEAD:refs/heads/codex/demo");
console.log("PASS separate Git identities, permissions, owner fallback and branch restrictions");

import { verifyRegistration } from "./review-deploy-key.mjs";
import { sha256 } from "./migration-gate.mjs";
const entry = {
  key: "ssh-ed25519 synthetic comment",
  id: prod.keyId,
  enabled: true,
  read_only: true,
};
const grant = { ...prod, credentialSha256: sha256("ssh-ed25519 synthetic") };
const report = checkGrant("Prod", grant, grant.credentialSha256);
verifyRegistration(grant, report, entry);
for (const diff of [
  { key: "ssh-ed25519 different" },
  { id: 2 },
  { read_only: false },
  { enabled: false },
])
  assert.throws(() => verifyRegistration(grant, report, { ...entry, ...diff }));
assert.throws(() => verifyRegistration(grant, { ...report, principal: "wrong" }, entry));
console.log("PASS reviewer registry binding and write-capable key rejection");
