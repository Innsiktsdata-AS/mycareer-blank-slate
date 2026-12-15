import assert from "node:assert/strict";
import { checkAccess, gitArgs, profileEnv } from "./machine-access.mjs";
const prod = { admin: false, maintain: false, triage: false, push: false, pull: true };
const worker = { ...prod, push: true, triage: true };
assert.equal(checkAccess("Prod", 2, 2, prod).github, "read");
assert.equal(checkAccess("Worker", 1, 1, worker).github, "write");
for (const [role, id, p] of [
  ["Prod", 1, worker],
  ["Worker", 1, prod],
  ["Worker", 2, worker],
  ["Worker", 1, { ...worker, admin: true }],
  ["Prod", 1, { ...prod, maintain: true }],
  ["Prod", 1, { ...prod, triage: true }],
]) {
  assert.throws(() => checkAccess(role, 1, id, p));
}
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
