// A family of measures: one kind of thing the Measurements count, such as
// the Factory's runs. Each lives in a folder of its own, with its tests and
// its recorded data, and is listed in families.ts. `measure` counts every
// family for each repo and for all repos together, over each period, and the
// renderer shows each in turn.
import { type Data, type RepoData, emptyRepo } from "./data.ts";
import type { Period, Periods } from "./periods.ts";
import type { Schedule } from "./schedule.ts";

// Everything a family may read, whichever repos it counts.
export type Context = { data: Data; schedule: Schedule; now: Date; periods: Periods };

// What one count covers: `repos` is one repo for its section, or every repo
// for the total. `context.data` holds them all, as a count may need to look
// across repos (a run in an Enrolled repo is reported on a Ticket in the Home
// repo).
export type Scope = { context: Context; repos: readonly string[]; period: Period };

// The data of the repos a count covers.
export const reposIn = ({ context, repos }: Pick<Scope, "context" | "repos">): RepoData[] =>
  context.data.repos.filter(({ repo }) => repos.includes(repo));

// One repo's data, empty when there is none.
export const repoData = (context: Context, name: string): RepoData =>
  context.data.repos.find(({ repo }) => repo === name) ?? emptyRepo(name);

// A Measurement past its threshold (GLOSSARY.md, "Flag"). `links` lead to
// what raised it.
export type Flag = { flag: string; text: string; links: string[] };

export type Family<Counts> = {
  // The heading of the family's part of each section.
  title: string;
  count: (scope: Scope) => Counts;
  // Markdown lines, for one section: the day's counts and the week's.
  render: (day: Counts, week: Counts) => string[];
  // Its counts as named numbers, in the order to show them: what Monday's
  // comparison sets side by side for last week and the week before. Every
  // family has some, so TypeScript refuses a family without them, and a new
  // family is in the comparison with no change to comparison.ts.
  numbers: (counts: Counts) => Record<string, number>;
  // The Flags it raises, from the total of every repo. The thresholds are in
  // thresholds.ts.
  flags?: (total: { day: Counts; week: Counts }, context: Context) => Flag[];
};
