// What the Measurements' tests share: the repos, the schedule, and a reader
// for the recorded GitHub data each family keeps in its `fixtures/` folder.
// The fixtures are real objects from GitHub's REST API, cut down to the
// fields in data.ts. A fixture made up for a case GitHub has no example of
// yet says so in its name.
import * as fs from "node:fs";
import * as path from "node:path";
import type { Data, RepoData } from "./data.ts";
import type { Flag } from "./family.ts";
import { type Measurements, measure } from "./measure.ts";

export const HOME = "trenddreamer/ship-it";
export const MARKETPLACE = "trenddreamer/ship-it-marketplace";

// A recorded fixture, by its path from measurements/.
export const fixture = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), "utf8")) as T;

// One repo's data, with nothing in it but what a test gives. A family that
// adds a field to RepoData adds its empty default here.
export const repo = (name: string, data: Partial<Omit<RepoData, "repo">> = {}): RepoData => ({
  repo: name,
  runs: [],
  comments: [],
  issues: [],
  events: [],
  pulls: [],
  checkRuns: [],
  charterCommits: [],
  teamLogs: [],
  ...data,
});

// docs/team/schedule.yml, as the workflow hands it over (yq's JSON).
export const SCHEDULE = {
  timezone: "Africa/Johannesburg",
  slot_hours: 5,
  slots: [
    { days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time: "17:00", budget: 2 },
    { days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], time: "22:00", budget: 2 },
    { days: ["mon", "tue", "wed", "thu", "fri"], time: "03:00", budget: 1 },
    { days: ["sat", "sun"], time: "07:00", budget: 2 },
    { days: ["sat", "sun"], time: "12:00", budget: 2 },
  ],
  routines: {
    scout: [
      {
        run: "research",
        days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        times: ["05:30", "12:30"],
      },
    ],
    lead: [
      {
        run: "triage",
        days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        times: ["06:00", "13:00"],
      },
    ],
    designer: [
      {
        run: "design",
        days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        times: ["06:00", "13:00"],
      },
      { run: "journey walk", days: ["wed"], times: [] },
    ],
    chief: [
      { run: "slot", at: "slots" },
      { run: "digest", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], times: ["06:30"] },
      { run: "weekly report", days: ["mon"], times: ["06:30"] },
    ],
    inspector: [{ run: "inspection", at: "slots", minutes_before: 15 }],
  },
};

// The Measurements of the Home repo and the Marketplace at `now`.
export const measureAt = (
  now: string,
  repos: { home?: RepoData; marketplace?: RepoData },
  schedule: unknown = SCHEDULE,
): Measurements => {
  const data: Data = {
    home: HOME,
    repos: [repos.home ?? repo(HOME), repos.marketplace ?? repo(MARKETPLACE)],
  };
  return measure({ data, schedule, now: new Date(now) });
};

// The Flags of one kind, so a test of one Flag isn't upset by another, such
// as the ready queue's, which an empty repo raises.
export const flagged = (measurements: Measurements, flag: string): Flag[] =>
  measurements.flags.filter((raised) => raised.flag === flag);
