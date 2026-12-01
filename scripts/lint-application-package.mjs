import { ESLint } from "eslint";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

// Freeze the inherited baseline; new code never inherits later main-branch debt.
const base = "8cb5f680d14401da3dcac7b89ad89856fef93c96";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const files = [
  ...new Set([
    ...git("diff", "--name-only", base).split("\n"),
    ...git("ls-files", "--others", "--exclude-standard").split("\n"),
  ]),
].filter((p) => /\.(ts|tsx|mjs)$/.test(p) && !p.endsWith("routeTree.gen.ts") && existsSync(p));
const eslint = new ESLint();
const fingerprint = (m, source) => {
  const lines = source.split("\n");
  const start = m.line - 1,
    end = (m.endLine ?? m.line) - 1;
  const snippet = lines.slice(start, end + 1).join("\n");
  // For inherited any/ts-nocheck errors compare the exact token, not its shifted line.
  const token =
    start === end ? lines[start]?.slice(m.column - 1, (m.endColumn ?? m.column) - 1) : snippet;
  return JSON.stringify([m.ruleId, m.message, token?.replace(/\s+/g, " ")]);
};
let inherited = 0,
  added = 0;
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const [current] = await eslint.lintText(source, { filePath: file });
  let oldSource = "";
  try {
    oldSource = git("show", `${base}:${file}`);
  } catch {
    /* New files have no baseline. */
  }
  const counts = new Map();
  if (oldSource) {
    const [old] = await eslint.lintText(oldSource, { filePath: file });
    for (const m of old.messages) {
      const key = fingerprint(m, oldSource);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  for (const m of current.messages) {
    const key = fingerprint(m, source),
      remaining = counts.get(key) ?? 0;
    if (remaining) {
      counts.set(key, remaining - 1);
      inherited++;
    } else {
      console.error(`${file}:${m.line}:${m.column} ${m.ruleId}: ${m.message}`);
      added++;
    }
  }
}
console.log(
  `Package lint: ${files.length} files; ${added} new violations; ${inherited} explicitly inherited baseline violations.`,
);
process.exitCode = added ? 1 : 0;
