// What the Measurements read: GitHub's data for each repo, as plain data.
// fetch-data.ts gets it from GitHub's REST API and cuts each object down to
// the fields typed here, so a test can feed `measure` recorded real data.
import type { IssueComment } from "../.sandcastle/agent-workflows/shared/steering-comments.ts";

// A job of a workflow run (`GET …/actions/runs/{id}/jobs?filter=all`), from
// every attempt of the run. A skipped job's `completed_at` can come before
// its `started_at`.
export type Job = {
  name: string;
  status: string;
  conclusion: string | null;
  run_attempt: number;
  started_at: string;
  completed_at: string | null;
  steps: { name: string; status: string; conclusion: string | null }[];
};

// A workflow run (`GET …/actions/runs`), with its jobs. `conclusion` and
// `run_attempt` are the latest attempt's.
export type Run = {
  id: number;
  name: string;
  html_url: string;
  event: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  run_attempt: number;
  jobs: Job[];
};

// A comment on an issue or a pull request (`GET …/issues/comments`).
export type Comment = IssueComment & { html_url: string };

// An issue (`GET …/issues`): every one open now, and every one updated in
// the periods. Pull requests are left out.
export type Issue = {
  number: number;
  html_url: string;
  state: string;
  labels: { name: string }[];
};

// A label, close or other event on an issue or a pull request
// (`GET …/issues/events`). `actor` is the account that did it: the Owner's
// (which the Team and the Owner's Claude Code act as too), or an App's bot.
// `label` is the label added or removed; `state_reason` is how a `closed`
// event closed it (`not_planned`, …).
export type IssueEvent = {
  event: string;
  created_at: string;
  actor: { login: string; type: string } | null;
  label: { name: string } | null;
  state_reason: string | null;
  issue: { number: number; html_url: string };
};

// A pull request (`GET …/pulls?state=all`), open or closed. `merged_at` is
// null for one closed unmerged, and `closed_at` for one still open.
export type Pull = {
  number: number;
  html_url: string;
  head: { ref: string };
  created_at: string;
  closed_at: string | null;
  merged_at: string | null;
  // The paths it changes (`GET …/pulls/{n}/files`), read only for one no
  // implement branch names a Ticket for: a `DESIGN.md` PR is known by them.
  files?: string[];
};

// A check-run on a commit a review's verdict read (`GET
// …/commits/{sha}/check-runs`): CI's jobs, and other apps' checks.
// `completed_at` is null while it runs.
export type CheckRun = {
  name: string;
  head_sha: string;
  status: string;
  conclusion: string | null;
  completed_at: string | null;
  html_url: string;
};

// A commit on the default branch that touched the Team's charters
// (`GET …/commits?path=docs/team`). `committer.date` is when it landed.
export type Commit = {
  sha: string;
  html_url: string;
  commit: { message: string; committer: { date: string } };
};

// A Team log (GLOSSARY.md): the week's issue labelled `team-log`, where each
// bot notes every run. Only the Home repo has them. The workflow opens each
// on its Monday at 00:00 SAST (`created_at`).
export type TeamLogIssue = {
  number: number;
  title: string;
  html_url: string;
  created_at: string;
  comments: Comment[];
};

// One repo's data: an Enrolled repo, or the Home repo. Each family of
// measures adds the data it reads here, and to fetch-data.ts's fetchers.
export type RepoData = {
  repo: string;
  runs: Run[];
  comments: Comment[];
  issues: Issue[];
  events: IssueEvent[];
  pulls: Pull[];
  checkRuns: CheckRun[];
  charterCommits: Commit[];
  teamLogs: TeamLogIssue[];
};

// A repo with no data. A family that adds a field to RepoData adds its
// empty default here.
export const emptyRepo = (repo: string): RepoData => ({
  repo,
  runs: [],
  comments: [],
  issues: [],
  events: [],
  pulls: [],
  checkRuns: [],
  charterCommits: [],
  teamLogs: [],
});

// `home` is the Home repo, where the Tickets are. It is in `repos` too.
export type Data = {
  home: string;
  repos: RepoData[];
};
