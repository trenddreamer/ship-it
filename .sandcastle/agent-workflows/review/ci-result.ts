// What CI said about the commit a review read, as the review's verdict puts
// it. The runs are the Enrolled repo's `pull_request` workflow runs on that
// commit (GitHub's `GET /repos/{owner}/{repo}/actions/runs?head_sha=…`), each
// with its jobs (`…/runs/{id}/jobs`), cut down to the fields read here. Its
// CI is whatever runs on pull requests, under any name: the lean-CI rules
// keep every Enrolled repo's checks there.
export type CiStep = { name: string; conclusion: string | null };
export type CiJob = { name: string; conclusion: string | null; steps: CiStep[] };
export type CiRun = {
  name: string;
  html_url: string;
  status: string;
  conclusion: string | null;
  jobs: CiJob[];
};

//   failed       a run finished red. The verdict can't pass.
//   running      none is red yet, and one hasn't finished.
//   passed       every run finished green.
//   unfinished   none is red or running, but one was cancelled.
//   none         no run had started.
export type CiState = "failed" | "running" | "passed" | "unfinished" | "none";

const RED = ["failure", "timed_out", "startup_failure", "action_required"];
const GREEN = ["success", "neutral", "skipped"];

export const ciState = (runs: CiRun[]): CiState => {
  if (runs.length === 0) return "none";
  if (runs.some((run) => run.status === "completed" && RED.includes(run.conclusion ?? "")))
    return "failed";
  if (runs.some((run) => run.status !== "completed")) return "running";
  return runs.every((run) => GREEN.includes(run.conclusion ?? "")) ? "passed" : "unfinished";
};

// Each red run, with the steps that failed in it: `- [CI](url): check › Journey`.
const failures = (runs: CiRun[]): string[] =>
  runs
    .filter((run) => RED.includes(run.conclusion ?? ""))
    .map((run) => {
      const steps = run.jobs
        .filter((job) => RED.includes(job.conclusion ?? ""))
        .flatMap((job) =>
          job.steps
            .filter((step) => RED.includes(step.conclusion ?? ""))
            .map((step) => `${job.name} › ${step.name}`),
        );
      return `- [${run.name}](${run.html_url})${steps.length > 0 ? `: ${steps.join(", ")}` : ""}`;
    });

const link = (runs: CiRun[]): string =>
  runs.map((run) => `[${run.name}](${run.html_url})`).join(", ");

// Each state's heading in the verdict: `## CI: <heading>`. The review
// workflow writes `## CI: UNKNOWN` itself when it couldn't read CI.
const HEADINGS: Record<CiState, string> = {
  failed: "FAILED",
  running: "RUNNING",
  passed: "PASSED",
  unfinished: "DID NOT FINISH",
  none: "NOT STARTED",
};

// The verdict's `## CI:` section. verdict.ts reads `## CI: FAILED` as
// changes requested, so a review never passes a commit whose CI is red.
export const ciSection = (sha: string, runs: CiRun[]): string => {
  const commit = `\`${sha.slice(0, 7)}\``;
  const state = ciState(runs);
  const heading = `## CI: ${HEADINGS[state]}`;
  switch (state) {
    case "failed":
      return [
        heading,
        `CI failed on ${commit}, the commit this review read, so it can't pass:`,
        ...failures(runs),
      ].join("\n");
    case "running":
      return `${heading}\nCI was still running on ${commit}, the commit this review read, when the review finished: ${link(runs)}. Its result decides the merge.`;
    case "passed":
      return `${heading}\nCI passed on ${commit}, the commit this review read.`;
    case "unfinished":
      return `${heading}\nCI on ${commit}, the commit this review read, was cancelled before it finished: ${link(runs)}.`;
    case "none":
      return `${heading}\nNo CI run had started on ${commit}, the commit this review read, when the review finished.`;
  }
};

// What a posted verdict's `## CI:` section says: the state, and the short
// commit it names (the commit the review read). `unknown` is the workflow's
// UNKNOWN section, which names none. A verdict from before the section
// existed (#95) has none, and reads as undefined.
export type VerdictCi = { state: CiState; sha: string } | { state: "unknown" };

const SECTION = /^## CI: ([A-Z ]+?)\s*$/m;
const COMMIT = /`([0-9a-f]{7,40})`/;

export const verdictCi = (verdict: string): VerdictCi | undefined => {
  const section = SECTION.exec(verdict);
  if (!section) return undefined;
  const state = (Object.keys(HEADINGS) as CiState[]).find((key) => HEADINGS[key] === section[1]);
  const sha = COMMIT.exec(verdict.slice(section.index))?.[1];
  return state && sha ? { state, sha } : { state: "unknown" };
};
