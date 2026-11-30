// The Measurements (GLOSSARY.md; spec #118): how the Factory and the Team
// are working, worked out from GitHub's data. `measure` is the one way in.
// Its result is exactly what measurements.json holds, and render.ts turns it
// into measurements.md.
import { type Candidates, candidates } from "./candidates/candidates.ts";
import type { Data } from "./data.ts";
import { type Comparison, comparison } from "./comparison.ts";
import { type Counts, families } from "./families.ts";
import type { Context, Flag } from "./family.ts";
import { type Period, type Periods, periods } from "./periods.ts";
import { parseSchedule } from "./schedule.ts";

export type Section = { day: Counts; week: Counts };

export type Measurements = {
  // When they were worked out.
  now: string;
  periods: Periods;
  flags: Flag[];
  // One section per repo, in the order of `data.repos`.
  repos: (Section & { repo: string })[];
  // Every repo together.
  total: Section;
  // What needs judgement, with links, for Chief or an audit.
  candidates: Candidates;
  // Only on a Monday: last week against the week before, for every repo
  // together.
  comparison?: Comparison;
};

const count = (context: Context, repos: readonly string[], period: Period): Counts =>
  Object.fromEntries(
    families().map(([key, family]) => [key, family.count({ context, repos, period })]),
  ) as Counts;

const section = (context: Context, repos: readonly string[]): Section => ({
  day: count(context, repos, context.periods.day),
  week: count(context, repos, context.periods.week),
});

export const measure = ({
  data,
  schedule,
  now,
}: {
  data: Data;
  // docs/team/schedule.yml, as parsed JSON. It is checked against its schema.
  schedule: unknown;
  now: Date;
}): Measurements => {
  const context: Context = {
    data,
    schedule: parseSchedule(schedule),
    now,
    periods: periods(now),
  };
  const total = section(
    context,
    data.repos.map(({ repo }) => repo),
  );
  const compared = comparison(context);
  return {
    now: now.toISOString(),
    periods: context.periods,
    flags: families().flatMap(
      ([key, family]) =>
        family.flags?.({ day: total.day[key], week: total.week[key] }, context) ?? [],
    ),
    repos: data.repos.map(({ repo }) => ({ repo, ...section(context, [repo]) })),
    total,
    candidates: candidates(context),
    ...(compared && { comparison: compared }),
  };
};
