// What a review's verdict, /tmp/review-verdict.md, comes to:
//
//   pass                both axes, `## Standards:` and `## Spec:`, say PASS.
//   changes-requested   either says CHANGES REQUESTED, or the workflow's
//                       `## CI:` section says FAILED (ci-result.ts). The
//                       Ticket and the pull request are marked blocked.
//   none                there is no `## Standards:` heading, so the run
//                       wrote no verdict (it broke, and the file holds the
//                       workflow's note). The pull request stays a draft.
//
// Only the axes' headings count, never what the reasoning under them says.
export type Outcome = "pass" | "changes-requested" | "none";

const HAS_VERDICT = /^## Standards:/m;
const ASKS_FOR_CHANGES = /^## (Standards|Spec):\s*CHANGES REQUESTED/im;
const CI_FAILED = /^## CI:\s*FAILED/im;

export const verdictOutcome = (verdict: string): Outcome => {
  if (!HAS_VERDICT.test(verdict)) return "none";
  return ASKS_FOR_CHANGES.test(verdict) || CI_FAILED.test(verdict) ? "changes-requested" : "pass";
};

// The verdict's list of rules the review wanted and could not find, which
// prompt.md asks for under this heading, one `- ` item per rule. The list
// ends at the next heading, or at the `---` before the workflow's footer.
const WANTED_RULES = "## Rules this review wanted and could not find";
const ENDS_LIST = /^(## |---$)/;
const NONE = /^none\.?$/i;

export const wantedRules = (verdict: string): string[] => {
  const lines = verdict.split("\n");
  const start = lines.indexOf(WANTED_RULES);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => ENDS_LIST.test(line));
  return rest
    .slice(0, end === -1 ? undefined : end)
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter((rule) => !NONE.test(rule));
};
