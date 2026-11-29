// Usage: GH_TOKEN=… node measurements/fetch-data.ts <registry.json> <home repo> > data.json
//
// Fetches what the Measurements read from GitHub's REST API, for every
// Enrolled repo in the Registry (`yq -o=json repos.yml`) and for the Home
// repo, and prints it as data.ts's Data. It only does I/O: the rules are in
// measure.ts and the families it lists, with their tests.
//
// It fetches from the start of the earliest period `measure` reports, so a
// period added to periods.ts is fetched with no change here. On a Monday
// that is the week before last, for Monday's comparison. A family that
// reads more of GitHub adds its fetcher to FETCHERS.
//
// GH_TOKEN reads every repo. While they are public, any token can (#56).
import * as fs from "node:fs";
import { implementBranch } from "../.sandcastle/agent-workflows/implement/branch.ts";
import { verdictCi } from "../.sandcastle/agent-workflows/review/ci-result.ts";
import type {
  CheckRun,
  Comment,
  Commit,
  Issue,
  IssueEvent,
  Job,
  Pull,
  RepoData,
  Run,
  TeamLogIssue,
} from "./data.ts";
import { periods } from "./periods.ts";

const API = "https://api.github.com";

const [registryFile, home] = process.argv.slice(2);
const token = process.env.GH_TOKEN;
if (!registryFile || !home?.includes("/") || !token) {
  console.error("Usage: GH_TOKEN=… node fetch-data.ts <registry.json> <owner/home-repo>");
  process.exit(1);
}

const get = async (url: string): Promise<Response> => {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!response.ok) throw new Error(`GET ${url}: ${response.status} ${await response.text()}`);
  return response;
};

// Every page of a list. `key` names the list when GitHub wraps it in an
// object (`{ workflow_runs: [...] }`). For a list GitHub sorts newest first
// with no `since` filter, `older` stops at the first item from before the
// window, and leaves it and the rest out.
const list = async <T>(
  path: string,
  key?: string,
  older: (item: T) => boolean = () => false,
): Promise<T[]> => {
  const items: T[] = [];
  let url: string | undefined = `${API}/${path}${path.includes("?") ? "&" : "?"}per_page=100`;
  while (url) {
    const response = await get(url);
    const page = (await response.json()) as T[] | Record<string, T[]>;
    const all = Array.isArray(page) ? page : (page[key ?? ""] ?? []);
    const stop = all.findIndex(older);
    items.push(...(stop === -1 ? all : all.slice(0, stop)));
    url =
      stop === -1 ? response.headers.get("link")?.match(/<([^>]+)>;\s*rel="next"/)?.[1] : undefined;
  }
  return items;
};

const pick = <T extends object, K extends keyof T>(object: T, keys: K[]): Pick<T, K> =>
  Object.fromEntries(keys.map((key) => [key, object[key]])) as Pick<T, K>;

// Each run with every attempt's jobs. A skipped run has none worth a call.
const fetchRuns = async (repo: string, since: Date): Promise<Run[]> => {
  const runs = await list<Omit<Run, "jobs">>(
    `repos/${repo}/actions/runs?created=${encodeURIComponent(`>=${since.toISOString()}`)}`,
    "workflow_runs",
  );
  // One at a time: GitHub limits bursts of requests from one token.
  const withJobs: Run[] = [];
  for (const run of runs)
    withJobs.push({
      ...pick(run, [
        "id",
        "name",
        "html_url",
        "event",
        "status",
        "conclusion",
        "created_at",
        "run_attempt",
      ]),
      jobs:
        run.conclusion === "skipped"
          ? []
          : (await list<Job>(`repos/${repo}/actions/runs/${run.id}/jobs?filter=all`, "jobs")).map(
              (job) => ({
                ...pick(job, [
                  "name",
                  "status",
                  "conclusion",
                  "run_attempt",
                  "started_at",
                  "completed_at",
                ]),
                steps: job.steps.map((step) => pick(step, ["name", "status", "conclusion"])),
              }),
            ),
    });
  return withJobs;
};

// A comment cut down to data.ts's fields.
const trimComment = (comment: Comment): Comment => ({
  ...pick(comment, ["html_url", "author_association", "created_at", "body"]),
  user: comment.user && pick(comment.user, ["login", "type"]),
});

// Comments on issues and pull requests, updated since then.
const fetchComments = async (repo: string, since: Date): Promise<Comment[]> =>
  (
    await list<Comment>(
      `repos/${repo}/issues/comments?since=${encodeURIComponent(since.toISOString())}`,
    )
  ).map(trimComment);

// The Home repo's Team logs (issues labelled `team-log`) active since then,
// open or closed, each with all its comments: the bots' run notes.
const fetchTeamLogs = async (repo: string, since: Date): Promise<TeamLogIssue[]> => {
  if (repo !== home) return [];
  const issues = await list<Omit<TeamLogIssue, "comments">>(
    `repos/${repo}/issues?labels=team-log&state=all&since=${encodeURIComponent(since.toISOString())}`,
  );
  const logs: TeamLogIssue[] = [];
  for (const issue of issues)
    logs.push({
      ...pick(issue, ["number", "title", "html_url", "created_at"]),
      comments: (await list<Comment>(`repos/${repo}/issues/${issue.number}/comments`)).map(
        trimComment,
      ),
    });
  return logs;
};

// The check-runs on each commit a review's verdict, posted since then,
// says CI was read on (ci-result.ts reads the verdict's CI section).
const fetchCheckRuns = async (repo: string, since: Date): Promise<CheckRun[]> => {
  const shas = new Set(
    (await fetchComments(repo, since)).flatMap(({ body }) => {
      const ci = verdictCi(body);
      return ci && "sha" in ci ? [ci.sha] : [];
    }),
  );
  const checkRuns: CheckRun[] = [];
  for (const sha of shas)
    checkRuns.push(
      ...(await list<CheckRun>(`repos/${repo}/commits/${sha}/check-runs`, "check_runs")).map(
        (check) => pick(check, ["name", "head_sha", "status", "conclusion", "html_url"]),
      ),
    );
  return checkRuns;
};

// Every issue open now (the ready queue), and every one updated since then
// (an Idea declined, a design Ticket its PR closed). Not pull requests.
const fetchIssues = async (repo: string, since: Date): Promise<Issue[]> => {
  const found = [
    ...(await list<Issue & { pull_request?: unknown }>(`repos/${repo}/issues?state=open`)),
    ...(await list<Issue & { pull_request?: unknown }>(
      `repos/${repo}/issues?state=all&since=${encodeURIComponent(since.toISOString())}`,
    )),
  ].filter((issue) => !issue.pull_request);
  return [...new Map(found.map((issue) => [issue.number, issue])).values()].map((issue) => ({
    ...pick(issue, ["number", "html_url", "state"]),
    labels: issue.labels.map(({ name }) => ({ name })),
  }));
};

// Label, close and merge events on issues and pull requests since then,
// newest first.
const fetchEvents = async (repo: string, since: Date): Promise<IssueEvent[]> =>
  (
    await list<IssueEvent>(
      `repos/${repo}/issues/events`,
      undefined,
      (event) => Date.parse(event.created_at) < since.getTime(),
    )
  ).map((event) => ({
    ...pick(event, ["event", "created_at", "state_reason"]),
    actor: event.actor && pick(event.actor, ["login", "type"]),
    label: event.label && { name: event.label.name },
    issue: pick(event.issue, ["number", "html_url"]),
  }));

// Pull requests updated since then, most recently updated first: any closed
// or merged since then is among them. Only one no implement branch names a
// Ticket for gets its files read: a `DESIGN.md` PR is known by them.
const fetchPulls = async (repo: string, since: Date): Promise<Pull[]> => {
  const pulls = (
    await list<Pull & { updated_at: string }>(
      `repos/${repo}/pulls?state=all&sort=updated&direction=desc`,
      undefined,
      (pull) => Date.parse(pull.updated_at) < since.getTime(),
    )
  ).map((pull) => ({
    ...pick(pull, ["number", "html_url", "created_at", "closed_at", "merged_at"]),
    head: pick(pull.head, ["ref"]),
  }));
  const withFiles: Pull[] = [];
  // One at a time: GitHub limits bursts of requests from one token.
  for (const pull of pulls)
    withFiles.push(
      implementBranch(pull.head.ref)
        ? pull
        : {
            ...pull,
            files: (
              await list<{ filename: string }>(`repos/${repo}/pulls/${pull.number}/files`)
            ).map(({ filename }) => filename),
          },
    );
  return withFiles;
};

// Commits to the Team's charters, docs/team/, on the default branch since
// then. A repo with no such folder has none.
const fetchCharterCommits = async (repo: string, since: Date): Promise<Commit[]> =>
  (
    await list<Commit>(
      `repos/${repo}/commits?path=docs/team&since=${encodeURIComponent(since.toISOString())}`,
    )
  ).map((commit) => ({
    ...pick(commit, ["sha", "html_url"]),
    commit: {
      message: commit.commit.message,
      committer: pick(commit.commit.committer, ["date"]),
    },
  }));

// One fetcher for each field of RepoData.
const FETCHERS: {
  [Key in keyof Omit<RepoData, "repo">]: (repo: string, since: Date) => Promise<RepoData[Key]>;
} = {
  runs: fetchRuns,
  comments: fetchComments,
  issues: fetchIssues,
  events: fetchEvents,
  pulls: fetchPulls,
  checkRuns: fetchCheckRuns,
  charterCommits: fetchCharterCommits,
  teamLogs: fetchTeamLogs,
};

const fetchRepo = async (repo: string, since: Date): Promise<RepoData> => ({
  repo,
  ...(Object.fromEntries(
    await Promise.all(
      Object.entries(FETCHERS).map(async ([key, fetcher]) => [key, await fetcher(repo, since)]),
    ),
  ) as Omit<RepoData, "repo">),
});

const registry = JSON.parse(fs.readFileSync(registryFile, "utf8")) as {
  repos: { repo: string }[];
};
const since = new Date(
  Math.min(...Object.values(periods(new Date())).map(({ start }) => Date.parse(start))),
);
const repos = [home, ...registry.repos.map(({ repo }) => repo).filter((repo) => repo !== home)];

process.stdout.write(
  JSON.stringify({
    home,
    repos: await Promise.all(repos.map((repo) => fetchRepo(repo, since))),
  }),
);
