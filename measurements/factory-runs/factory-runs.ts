// The Factory's runs (spec #118, #120): how many of each kind, how many
// failed and why, and the minutes they took.
import { statusRuns } from "../../.sandcastle/agent-workflows/shared/status-comment.ts";
import { usageLimit } from "../../.sandcastle/agent-workflows/shared/usage-limit.ts";
import type { Comment, Job, Run } from "../data.ts";
import type { Context, Family, Flag, Scope } from "../family.ts";
import { within } from "../periods.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderFactoryRuns } from "./render.ts";

// The kinds of Factory run, named as the shared workflows' jobs are
// (`explore / apply`, `review / review`), or as the Home repo's own
// workflows named them before the Factory moved out (a bare `explore`).
const KINDS = ["explore", "implement", "review"] as const;
export type Kind = (typeof KINDS)[number];

export type KindCount = { runs: number; failed: number; minutes: number };

// A failed Factory run. `comment` is the Factory's status comment that
// links it, on its Ticket, when there is one.
export type FailedRun = { repo: string; kind: Kind; run: string; at: string; comment?: string };

export type FactoryRuns = {
  kinds: Record<Kind, KindCount>;
  // Every workflow's minutes, the Factory's or not (CI, routing): what the
  // repo costs in Actions minutes once it is private (#56).
  minutes: number;
  // The failed runs, by cause: the most runs first, then the earliest.
  failures: { cause: string; runs: FailedRun[] }[];
};

// How a run, a job or a step ended, when it failed. A cancelled run didn't.
const FAILED = ["failure", "timed_out"];
const failed = (conclusion: string | null): boolean =>
  conclusion !== null && FAILED.includes(conclusion);

// The kind of the first job, not skipped, that names one. The shared
// workflows' caller skips a bare placeholder job for each kind it didn't run.
const kindOfJob = (job: Job): Kind | undefined =>
  KINDS.find((kind) => job.name.split(" / ")[0] === kind);

const kindOf = (run: Run): Kind | undefined => {
  const ran = run.jobs.find((job) => job.conclusion !== "skipped" && kindOfJob(job));
  return ran && kindOfJob(ran);
};

// A job's time from start to end. A skipped job's end can come before its
// start, and a job still running has no end yet: neither has any time.
const milliseconds = (job: Job): number =>
  Math.max(0, Date.parse(job.completed_at ?? job.started_at) - Date.parse(job.started_at));

// Every attempt's jobs count: a re-run costs its minutes again.
const runMilliseconds = (runs: Run[]): number =>
  runs.flatMap((run) => run.jobs).reduce((sum, job) => sum + milliseconds(job), 0);

const minutes = (ms: number): number => Math.round(ms / 6_000) / 10;

// Why a run failed. Claude's usage limit, when the Factory's comment on the
// Ticket quotes it. Otherwise the step that failed in each job that failed
// in its last attempt, as `<job> › <step>`, or the job alone when no step
// failed (it never got as far as one). A job stops at its first failed step.
const causeOf = (run: Run, comment: Comment | undefined): string => {
  if (comment && usageLimit(comment.body)) return "Claude's usage limit";
  const jobs = run.jobs
    .filter((job) => job.run_attempt === run.run_attempt && failed(job.conclusion))
    .map((job) => {
      const step = job.steps.find(({ conclusion }) => failed(conclusion));
      return step ? `${job.name} › ${step.name}` : job.name;
    });
  // A run that timed out shows its jobs as cancelled.
  return jobs.length > 0 ? jobs.join(", ") : `${run.name}: ${run.conclusion}`;
};

// The Factory's status comment for each run, by `<repo>#<id>`, from every
// repo's comments: a run in an Enrolled repo is reported on its Ticket in
// the Home repo.
const statusComments = (context: Context): Map<string, Comment> =>
  new Map(
    context.data.repos.flatMap(({ comments }) =>
      comments.flatMap((comment) =>
        statusRuns(comment.body).map(({ repo, id }) => [`${repo}#${id}`, comment] as const),
      ),
    ),
  );

const failures = (
  runs: { repo: string; run: Run; kind: Kind }[],
  comments: Map<string, Comment>,
): FactoryRuns["failures"] => {
  const byCause = new Map<string, FailedRun[]>();
  for (const { repo, run, kind } of runs.toSorted((a, b) =>
    a.run.created_at.localeCompare(b.run.created_at),
  )) {
    if (!failed(run.conclusion)) continue;
    const comment = comments.get(`${repo}#${run.id}`);
    const entry: FailedRun = { repo, kind, run: run.html_url, at: run.created_at };
    if (comment) entry.comment = comment.html_url;
    const key = causeOf(run, comment);
    byCause.set(key, [...(byCause.get(key) ?? []), entry]);
  }
  // Stable: causes with as many runs stay in order of their first.
  return [...byCause]
    .map(([cause, failedRuns]) => ({ cause, runs: failedRuns }))
    .toSorted((a, b) => b.runs.length - a.runs.length);
};

const count = ({ context, repos, period }: Scope): FactoryRuns => {
  const runs = context.data.repos
    .filter(({ repo }) => repos.includes(repo))
    .flatMap(({ repo, runs: repoRuns }) =>
      repoRuns.filter((run) => within(period, run.created_at)).map((run) => ({ repo, run })),
    );
  const factory = runs.flatMap(({ repo, run }) => {
    const kind = kindOf(run);
    return kind ? [{ repo, run, kind }] : [];
  });
  const kinds = Object.fromEntries(
    KINDS.map((kind) => {
      const ofKind = factory.filter((run) => run.kind === kind).map(({ run }) => run);
      return [
        kind,
        {
          runs: ofKind.length,
          failed: ofKind.filter((run) => failed(run.conclusion)).length,
          minutes: minutes(runMilliseconds(ofKind)),
        },
      ];
    }),
  ) as Record<Kind, KindCount>;
  return {
    kinds,
    minutes: minutes(runMilliseconds(runs.map(({ run }) => run))),
    failures: failures(factory, statusComments(context)),
  };
};

// The same failure cause, THRESHOLDS.sameFailureCause times or more in the
// 24 hours, in any repo.
const flags = ({ day }: { day: FactoryRuns }): Flag[] =>
  day.failures
    .filter(({ runs }) => runs.length >= THRESHOLDS.sameFailureCause)
    .map(({ cause, runs }) => ({
      flag: "Same failure cause",
      text: `\`${cause}\` failed ${runs.length} runs in the 24 hours.`,
      links: runs.map(({ run }) => run),
    }));

const KIND_NAMES: Record<Kind, string> = {
  explore: "Explore",
  implement: "Implement",
  review: "Review",
};

const numbers = ({ kinds, minutes: all }: FactoryRuns): Record<string, number> => ({
  ...Object.fromEntries(
    KINDS.flatMap((kind) => [
      [`${KIND_NAMES[kind]} runs`, kinds[kind].runs],
      [`${KIND_NAMES[kind]} runs failed`, kinds[kind].failed],
      [`${KIND_NAMES[kind]} minutes`, kinds[kind].minutes],
    ]),
  ),
  "Every workflow's minutes": all,
});

export const factoryRuns: Family<FactoryRuns> = {
  title: "Factory runs",
  count,
  numbers,
  render: renderFactoryRuns,
  flags,
};
