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

export function checkAccess(role, configured, actual, permissions) {
  const wanted = { Worker: "write", Prod: "read" };
  check(
    Object.hasOwn(wanted, role) &&
      configured === actual &&
      Number.isSafeInteger(actual) &&
      actual > 0,
  );
  check(permissions.pull === true && permissions.admin === false && permissions.maintain === false);
  check(
    role === "Worker"
      ? permissions.push === true
      : permissions.push === false && permissions.triage === false,
  );
  return { github: wanted[role], principal: sha256(String(actual)) };
}

export function machineIdentity(role) {
  check(role === "Worker" || role === "Prod");
  const base = join(homedir(), ".config/karrierenmin");
  const dir = join(base, "gh-" + role.toLowerCase());
  for (const path of [base, dir]) {
    const st = lstatSync(path);
    check(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077));
  }
  const setting = (name) => {
    const path = join(base, name);
    const st = lstatSync(path);
    check(st.isFile() && st.uid === process.getuid() && !(st.mode & 0o077));
    return readFileSync(path, "utf8").trim();
  };
  check(setting("role") === role);
  const id = Number(setting("github-id"));
  const env = profileEnv(dir, homedir(), process.env.PATH);
  const api = (endpoint) =>
    JSON.parse(
      execFileSync("gh", ["api", "--hostname", "github.com", endpoint], {
        env,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 15000,
      }),
    );
  return { ...checkAccess(role, id, api("user").id, api("repos/" + repo).permissions), env };
}

export function gitArgs(role, action, branch) {
  const args = [
    "-c",
    "credential.helper=",
    "-c",
    "credential.helper=!gh auth git-credential",
    "-c",
    "credential.interactive=false",
  ];
  if (action === "verify" && ["Worker", "Prod"].includes(role))
    return [...args, "ls-remote", "--exit-code", remote, "HEAD"];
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
