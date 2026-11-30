// The merge step (spec #118, #123): the pull requests merged, how long a
// passed one waited for Inspector, and whether a review passed a commit
// whose CI then went red. Verdicts are read with the review's own rules:
// verdict.ts for the outcome, ci-result.ts for the CI section and CI's state.
import {
  type CiRun,
  ciState,
  verdictCi,
} from "../../.sandcastle/agent-workflows/review/ci-result.ts";
import { verdictOutcome } from "../../.sandcastle/agent-workflows/review/verdict.ts";
import type { CheckRun, Comment, RepoData } from "../data.ts";
import type { Context, Family, Flag, Scope } from "../family.ts";
import { type Period, within } from "../periods.ts";
import { dueRuns } from "../schedule-times.ts";
import { inspectorDecision } from "../team-comments.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderMergeStep } from "./render.ts";

// A passed pull request's wait for Inspector: from the verdict that passed
// it to Inspector's first decision after it. `decided` is the decision's
// own words (`merge`, `send back`, `Owner`).
export type InspectorWait = {
  pr: string;
  verdict: string;
  decision: string;
  decided: string;
  // When Inspector decided.
  at: string;
  minutes: number;
};

// A verdict that passed with CI still running on the commit it read
// (`sha`, short), where the check-runs on that commit then failed. `at`:
// when CI went red, or the verdict, if CI was red before it.
export type RedCi = { pr: string; verdict: string; sha: string; at: string; checks: string[] };

export type MergeStep = {
  // Pull requests merged.
  merged: number;
  // The waits Inspector ended in the period, in the order it ended them.
  waits: InspectorWait[];
  // The passing verdicts on commits whose CI went red in the period.
  redCi: RedCi[];
  // The passing verdicts in the period with no CI section (before #95),
  // which can't be judged.
  notJudged: number;
};

// The pull request a comment is on, by its URL, or undefined for an issue's.
const pullRequestOf = (comment: Comment): string | undefined =>
  /^(.*\/pull\/\d+)#/.exec(comment.html_url)?.[1];

// Each pull request's comments, oldest first.
const byPullRequest = (comments: Comment[]): Map<string, Comment[]> => {
  const pulls = new Map<string, Comment[]>();
  for (const comment of comments.toSorted((a, b) => a.created_at.localeCompare(b.created_at))) {
    const pr = pullRequestOf(comment);
    if (pr) pulls.set(pr, [...(pulls.get(pr) ?? []), comment]);
  }
  return pulls;
};

const minutesBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 60_000);

// A verdict that passes waits for Inspector; one that asks for changes
// ends that wait, as the pull request is no longer passed. A comment that
// is no verdict changes nothing.
const waitsOn = (pr: string, comments: Comment[]): InspectorWait[] => {
  const waits: InspectorWait[] = [];
  let passed: Comment | undefined;
  for (const comment of comments) {
    const outcome = verdictOutcome(comment.body);
    if (outcome !== "none") passed = outcome === "pass" ? comment : undefined;
    const decision = inspectorDecision(comment.body);
    if (decision && passed) {
      waits.push({
        pr,
        verdict: passed.html_url,
        decision: comment.html_url,
        decided: decision.decision,
        at: comment.created_at,
        minutes: minutesBetween(passed.created_at, comment.created_at),
      });
      passed = undefined;
    }
  }
  return waits;
};

// A check-run read as ci-result.ts reads a CI run: by its status and
// conclusion alone.
const asCiRun = ({ name, html_url, status, conclusion }: CheckRun): CiRun => ({
  name,
  html_url,
  status,
  conclusion,
  jobs: [],
});

// The repo's passing verdicts that passed with CI running and whose
// check-runs then failed, in the period CI went red: at the first failed
// check-run's end, or the verdict, if that came later. However old the
// verdict, each is counted in one 24 hours. And the passing verdicts in the
// period with no CI section, which can't be judged.
const verdictsOnCi = (
  { comments, checkRuns }: RepoData,
  period: Period,
): Pick<MergeStep, "redCi" | "notJudged"> => {
  const passing = comments.filter(({ body }) => verdictOutcome(body) === "pass");
  const redCi = passing.flatMap((comment): RedCi[] => {
    const ci = verdictCi(comment.body);
    const pr = pullRequestOf(comment);
    if (ci?.state !== "running" || !pr) return [];
    const failed = checkRuns.filter(
      (check) => check.head_sha.startsWith(ci.sha) && ciState([asCiRun(check)]) === "failed",
    );
    if (failed.length === 0) return [];
    const wentRed = failed
      .map(({ completed_at }) => completed_at ?? comment.created_at)
      .toSorted()[0]!;
    const at = wentRed > comment.created_at ? wentRed : comment.created_at;
    if (!within(period, at)) return [];
    return [
      { pr, verdict: comment.html_url, sha: ci.sha, at, checks: failed.map((c) => c.html_url) },
    ];
  });
  return {
    redCi,
    notJudged: passing.filter(
      (comment) => within(period, comment.created_at) && verdictCi(comment.body) === undefined,
    ).length,
  };
};

const count = ({ context, repos, period }: Scope): MergeStep => {
  const data = context.data.repos.filter(({ repo }) => repos.includes(repo));
  const onCi = data.map((repo) => verdictsOnCi(repo, period));
  return {
    merged: data
      .flatMap(({ pulls }) => pulls)
      .filter(({ merged_at }) => merged_at !== null && within(period, merged_at)).length,
    waits: data
      .flatMap(({ comments }) => [...byPullRequest(comments)])
      .flatMap(([pr, comments]) => waitsOn(pr, comments))
      .filter(({ at }) => within(period, at))
      .toSorted((a, b) => a.at.localeCompare(b.at)),
    redCi: onCi.flatMap(({ redCi }) => redCi),
    notJudged: onCi.reduce((sum, { notJudged }) => sum + notJudged, 0),
  };
};

// `owner/repo#n`, from a pull request's URL.
const reference = (pr: string): string => pr.replace(/^https:\/\/github\.com\/(.*)\/pull\//, "$1#");

// "2026-11-29 21:45 SAST".
const sast = (time: string): string =>
  `${new Date(Date.parse(time) + 2 * 60 * 60_000).toISOString().slice(0, 16).replace("T", " ")} SAST`;

// Each open pull request whose last verdict passed it, with no decision
// from Inspector since, after THRESHOLDS.inspectorRunsDue of Inspector's
// runs have come due (docs/team/schedule.yml).
const waitingForInspector = (context: Context): Flag[] =>
  context.data.repos.flatMap(({ pulls, comments }) => {
    const onPulls = byPullRequest(comments);
    return pulls
      .filter(({ closed_at }) => closed_at === null)
      .flatMap(({ html_url }) => {
        const prComments = onPulls.get(html_url) ?? [];
        const verdict = prComments.findLast(({ body }) => verdictOutcome(body) !== "none");
        if (!verdict || verdictOutcome(verdict.body) !== "pass") return [];
        const decided = prComments.some(
          ({ body, created_at }) => created_at > verdict.created_at && inspectorDecision(body),
        );
        const due = dueRuns(context.schedule, verdict.created_at, context.now.toISOString())
          .filter(({ bot }) => bot === "inspector")
          .at(THRESHOLDS.inspectorRunsDue - 1);
        if (decided || !due) return [];
        return [
          {
            flag: "Passed PR waiting for Inspector",
            text: `${reference(html_url)} passed review and still waits for Inspector after its run due at ${sast(due.at)}.`,
            links: [html_url, verdict.html_url],
          },
        ];
      });
  });

// Every passing verdict whose CI went red in the 24 hours, so each is
// flagged once, and every passed pull request still waiting for Inspector.
const flags = ({ day }: { day: MergeStep }, context: Context): Flag[] => [
  ...day.redCi.map(({ pr, verdict, sha, checks }) => ({
    flag: "Passing verdict on red CI",
    text: `A review passed ${reference(pr)} with CI running on \`${sha}\`, and CI then failed.`,
    links: [verdict, ...checks],
  })),
  ...waitingForInspector(context),
];

const numbers = ({ merged, waits, redCi, notJudged }: MergeStep): Record<string, number> => ({
  "PRs merged": merged,
  "Waits for Inspector": waits.length,
  "Longest wait for Inspector (min)": Math.max(0, ...waits.map(({ minutes }) => minutes)),
  "Passing verdicts on red CI": redCi.length,
  "Passing verdicts not judged": notJudged,
});

export const mergeStep: Family<MergeStep> = {
  title: "Merge step",
  count,
  numbers,
  render: renderMergeStep,
  flags,
};
