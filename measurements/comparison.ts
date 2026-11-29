// Monday's comparison (spec #118, #126): the full week before set against
// the week before that, for every measure of every family, over every repo
// together, ready for Chief's weekly report. Each week is counted the way
// the week so far is, and each family names its own numbers, so nothing
// here knows any family.
import type { Context } from "./family.ts";
import type { Period } from "./periods.ts";
import { families } from "./families.ts";

export type Comparison = {
  lastWeek: Period;
  weekBefore: Period;
  // Each family's numbers, in families.ts' order and then each family's
  // own: last week's, then any only the week before had.
  measures: { family: string; measure: string; weekBefore: number; lastWeek: number }[];
};

// Undefined but on a Monday, when the periods hold both weeks.
export const comparison = (context: Context): Comparison | undefined => {
  const { lastWeek, weekBefore } = context.periods;
  if (!lastWeek || !weekBefore) return undefined;
  const repos = context.data.repos.map(({ repo }) => repo);
  return {
    lastWeek,
    weekBefore,
    measures: families().flatMap(([, family]) => {
      const numbers = (period: Period) => family.numbers(family.count({ context, repos, period }));
      const before = numbers(weekBefore);
      const last = numbers(lastWeek);
      // A measure only one week has, such as a cause of failure, is none in
      // the other.
      const measures = new Set([...Object.keys(last), ...Object.keys(before)]);
      return [...measures].map((measure) => ({
        family: family.title,
        measure,
        weekBefore: before[measure] ?? 0,
        lastWeek: last[measure] ?? 0,
      }));
    }),
  };
};
