import * as fs from "node:fs";
import { type CiRun, ciSection } from "./ci-result.ts";

// Usage: node ci-section.ts <sha> < runs.json
//
// Reads the CI runs on the reviewed commit, each with its jobs, as JSON
// (see ci-result.ts), and prints the verdict's `## CI:` section. The rule
// and its tests are in ci-result.ts.
//
// Node runs this file as it is, with no `npm ci`: it imports only Node's
// builtins and `./ci-result.ts`.
const sha = process.argv[2];
if (!sha) {
  console.error("Usage: node ci-section.ts <sha> < runs.json");
  process.exit(1);
}
const runs = JSON.parse(fs.readFileSync(0, "utf8")) as CiRun[];
process.stdout.write(`${ciSection(sha, runs)}\n`);
