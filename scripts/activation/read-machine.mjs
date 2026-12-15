// Run locally on each host under the deployment identity. Output stays private.
// Does not start Docker, request secrets, or change access.
import { execFileSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { hostname } from "node:os";
import { machineIdentity, gitArgs } from "./machine-access.mjs";

const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 16777216,
    timeout: 10000,
  }).trim();
try {
  const role = process.argv[2];
  if (!["Worker", "Prod"].includes(role)) throw Error();
  const { github, principal, credentialKind, grantExpiresAt, env } = machineIdentity(role);
  execFileSync("git", gitArgs(role, "verify"), { env, stdio: "ignore", timeout: 20000 });
  let readOnlyCheckout = false;
  try {
    accessSync(".", constants.W_OK);
  } catch (err) {
    if (!["EACCES", "EROFS"].includes(err.code)) throw err;
    readOnlyCheckout = true;
  }
  const report = {
    host: hostname(),
    principal,
    credentialKind,
    grantExpiresAt,
    github,
    readOnlyCheckout,
    commit: run("git", "rev-parse", "HEAD"),
    localCodex: Boolean(run("codex", "--version")),
    observedAt: Date.now(),
  };
  if (role === "Prod") {
    if (process.argv[3] === "--drained") {
      const label = "no.karrierenmin.career-material";
      const system = run("/bin/launchctl", "print", "system");
      if (!system.startsWith("system = {") || system.includes(label)) throw Error();
      try {
        run("/bin/launchctl", "print", "system/" + label);
        throw Error();
      } catch (err) {
        if (
          err.status !== 113 ||
          !err.stderr?.includes("Could not find service") ||
          !err.stderr.includes(label)
        )
          throw err;
      }
      report.careerSchedules = 0;
    } else {
      const job = run("/bin/launchctl", "print", "system/no.karrierenmin.career-material");
      if (
        !job.includes("scripts/activation/career-tick.mjs") ||
        !/run interval = 300 seconds/.test(job)
      )
        throw Error();
      report.careerSchedules = 1;
    }
    const ids = run(
      "docker",
      "--context",
      "desktop-linux",
      "ps",
      "--filter",
      "label=com.docker.compose.project=karrierenmin-worker",
      "--filter",
      "label=com.docker.compose.service=worker",
      "--format",
      "{{.ID}}",
    )
      .split("\n")
      .filter(Boolean);
    report.packageWorkers = ids.length;
    report.roleMountVerified =
      ids.length === 1 &&
      run(
        "docker",
        "--context",
        "desktop-linux",
        "inspect",
        "--format",
        '{{range .Mounts}}{{if eq .Destination "/run/secrets/km_role"}}{{.RW}}{{end}}{{end}}',
        ids[0],
      ) === "false";
  }
  console.log(JSON.stringify(report));
  if (
    !report.localCodex ||
    (role === "Prod"
      ? github !== "read" || !report.readOnlyCheckout || !report.roleMountVerified
      : github !== "write" || readOnlyCheckout)
  )
    process.exitCode = 1;
} catch {
  console.error("Incomplete machine inventory. Release blocked.");
  process.exitCode = 2;
}
