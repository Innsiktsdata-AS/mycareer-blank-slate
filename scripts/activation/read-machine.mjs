// Run locally on each host under the deployment identity. Output stays private.
// Does not start Docker, request secrets, or change access.
import { execFileSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { hostname } from "node:os";
import { sha256 } from "./migration-gate.mjs";

const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 10000,
  }).trim();
try {
  const role = process.argv[2];
  if (!["Worker", "Prod"].includes(role)) throw Error();
  const permissions = JSON.parse(
    run("gh", "api", "repos/Innsiktsdata-AS/mycareer-blank-slate", "--jq", ".permissions"),
  );
  const github = permissions.admin
    ? "admin"
    : permissions.maintain
      ? "maintain"
      : permissions.push
        ? "write"
        : permissions.triage
          ? "triage"
          : permissions.pull
            ? "read"
            : "none";
  const principal = sha256(run("gh", "api", "user", "--jq", ".id"));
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
    github,
    readOnlyCheckout,
    commit: run("git", "rev-parse", "HEAD"),
    localCodex: Boolean(run("codex", "--version")),
    observedAt: Date.now(),
  };
  if (role === "Prod") {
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
