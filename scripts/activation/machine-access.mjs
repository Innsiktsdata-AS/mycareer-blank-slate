import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./migration-gate.mjs";

const repo = "Innsiktsdata-AS/mycareer-blank-slate";
const remote = "https://github.com/" + repo + ".git";
function check(ok) {
  if (!ok) throw Error("machine-access-denied");
}

export function profileEnv(dir, home, path) {
  return {
    HOME: home,
    PATH: path,
    GH_CONFIG_DIR: dir,
    GH_HOST: "github.com",
    GH_PROMPT_DISABLED: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "/usr/bin/false",
  };
}

// GitHub reports the account's repository role, not the effective grant of
// a particular credential. Pin a separate independently reviewed grant.
export const repositoryId = 1277320786;
export function checkGrant(role, grant, digest, now = Date.now()) {
  check(
    grant.role === role &&
      grant.repositoryId === repositoryId &&
      Number.isSafeInteger(grant.expiresAt) &&
      grant.expiresAt > now &&
      /^[0-9a-f]{64}$/.test(digest) &&
      digest === grant.credentialSha256,
  );
  if (role === "Prod") {
    check(
      grant.kind === "deploy-key" &&
        grant.read_only === true &&
        grant.enabled === true &&
        Number.isSafeInteger(grant.keyId) &&
        grant.keyId > 0,
    );
  } else {
    check(
      role === "Worker" &&
        grant.kind === "fine-grained" &&
        grant.repositoryCount === 1 &&
        Number.isSafeInteger(grant.accountId) &&
        grant.accountId > 0 &&
        grant.permissions?.contents === "write" &&
        Object.entries(grant.permissions).every(
          ([k, v]) =>
            k === "contents" ||
            (k === "metadata" && v === "read") ||
            (k === "pull_requests" && v === "write"),
        ),
    );
  }
  return {
    github: role === "Prod" ? "read" : "write",
    credentialKind: grant.kind,
    principal: sha256(grant.kind + ":" + digest),
    grantExpiresAt: grant.expiresAt,
  };
}

function pinnedGrant(role) {
  const dir = "/etc/karrierenmin";
  const path = join(dir, "git-" + role.toLowerCase() + ".json");
  for (const file of [dir, path]) {
    const st = lstatSync(file);
    check((file === dir ? st.isDirectory() : st.isFile()) && st.uid === 0 && !(st.mode & 0o022));
  }
  return JSON.parse(readFileSync(path, "utf8"));
}

export function sshCommand(base) {
  check(/^\/[a-zA-Z0-9_./-]+$/.test(base));
  return [
    "/usr/bin/ssh",
    "-F /dev/null",
    "-o BatchMode=yes",
    "-o IdentitiesOnly=yes",
    "-o IdentityAgent=none",
    "-o ForwardAgent=no",
    "-o StrictHostKeyChecking=yes",
    "-o GlobalKnownHostsFile=/dev/null",
    "-o UserKnownHostsFile=" + base + "/known_hosts",
    "-i " + base + "/deploy_ed25519",
  ].join(" ");
}

export function machineIdentity(role) {
  check(role === "Worker" || role === "Prod");
  const base = join(homedir(), ".config/karrierenmin");
  const dir = join(base, "gh-" + role.toLowerCase());
  for (const path of [base, dir]) {
    const st = lstatSync(path);
    check(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077));
  }
  const privatePath = (name) => {
    const path = join(base, name);
    const st = lstatSync(path);
    check(st.isFile() && st.uid === process.getuid() && !(st.mode & 0o077));
    return path;
  };
  check(readFileSync(privatePath("role"), "utf8").trim() === role);
  const grant = pinnedGrant(role);
  const env = profileEnv(dir, homedir(), process.env.PATH);
  const run = (cmd, args) =>
    execFileSync(cmd, args, {
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 15000,
    }).trim();
  if (role === "Prod") {
    const key = privatePath("gh-prod/deploy_ed25519");
    privatePath("gh-prod/known_hosts");
    const pub = run("/usr/bin/ssh-keygen", ["-y", "-P", "", "-f", key]).split(/\s+/);
    check(pub[0] === "ssh-ed25519" && pub[1]);
    env.GIT_SSH_COMMAND = sshCommand(dir);
    return { ...checkGrant(role, grant, sha256(pub.slice(0, 2).join(" "))), env };
  }
  const token = readFileSync(privatePath("gh-worker/token"), "utf8").trim();
  check(/^github_pat_[a-zA-Z0-9_]+$/.test(token));
  const identity = checkGrant(role, grant, sha256(token));
  env.GH_TOKEN = token;
  const api = (endpoint) => JSON.parse(run("gh", ["api", "--hostname", "github.com", endpoint]));
  check(api("user").id === grant.accountId && api("repos/" + repo).id === repositoryId);
  return { ...identity, env };
}

export function gitArgs(role, action, branch) {
  const args = [
    "-c",
    "credential.helper=",
    ...(role === "Worker" ? ["-c", "credential.helper=!gh auth git-credential"] : []),
    "-c",
    "credential.interactive=false",
  ];
  if (action === "verify" && ["Worker", "Prod"].includes(role))
    return [
      ...args,
      "ls-remote",
      "--exit-code",
      role === "Prod" ? "git@github.com:" + repo + ".git" : remote,
      "HEAD",
    ];
  if (action === "fetch" && role === "Worker") return [...args, "fetch", remote];
  check(action === "push" && role === "Worker" && /^codex\/[a-zA-Z0-9._/-]+$/.test(branch));
  return [...args, "push", remote, "HEAD:refs/heads/" + branch];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [, , role, action] = process.argv;
    const { env } = machineIdentity(role);
    const git = (args) =>
      execFileSync("git", args, {
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 60000,
      }).trim();
    git(gitArgs(role, action, action === "push" ? git(["branch", "--show-current"]) : ""));
    console.log("Machine identity and Git operation verified.");
  } catch {
    console.error(
      "Access blocked. Check dedicated profile, repository role and branch. No owner fallback.",
    );
    process.exitCode = 1;
  }
}
