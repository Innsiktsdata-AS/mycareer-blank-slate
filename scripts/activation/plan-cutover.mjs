// Private input files only. No provider credentials or network calls.
import { readFileSync } from "node:fs";
import { transition } from "./career-cutover.mjs";

try {
  const [db, ops] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, "utf8")));
  const result = transition(db, ops);
  console.log(result);
  if (!result.startsWith("READY_") && result !== "VERIFY_COMPLETE") process.exitCode = 1;
} catch {
  console.error("Invalid cutover snapshot. No action taken.");
  process.exitCode = 2;
}
