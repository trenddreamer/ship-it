// The Team's schedule against the Team log (spec #118): when each bot was
// due to run, by docs/team/schedule.yml, and whether it noted the run on
// that week's Team log, signed `— <Role> (Marketplace Team)`. A bot with
// nothing to do leaves no other trace, so a missing note is how a stopped
// bot shows. A week with no Team log is one Flag, not a missed run each.
import type { Data, TeamLogIssue } from "../data.ts";
import type { Context, Family, Flag } from "../family.ts";
import { MINUTE, mondayOf, sast, sastDate } from "../sast.ts";
import { dueRuns } from "../schedule-times.ts";
import { runNoted, signature } from "../team-comments.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderTeamLog } from "./render.ts";

// A run due with no note in time. `at` is when it was due.
export type MissedRun = { run: string; at: string };

// One bot's runs due in the period, in weeks with a Team log open when each
// was due. A run whose hour is not yet over is in `due` but neither `ran`
// nor `missed`.
export type BotRuns = { bot: string; due: number; ran: number; missed: MissedRun[] };

// In the order of the schedule's routines. Empty for a repo other than the
// Home repo, where the Team log is.
export type TeamLog = { bots: BotRuns[] };

// The title the workflow gives the Team log of the week `time` falls in.
const titleOf = (time: string): string => `Team log: week of ${sastDate(mondayOf(time))}`;

// The Team log of the week `time` falls in, if it was open by then. Only the
// Home repo has them.
const logOf = (data: Data, time: string): TeamLogIssue | undefined =>
  data.repos
    .flatMap(({ teamLogs }) => teamLogs)
    .find(({ title, created_at }) => title === titleOf(time) && created_at <= time);

const role = (bot: string): string => bot.charAt(0).toUpperCase() + bot.slice(1);

// This week's Team log, missing THRESHOLDS.teamLogOpenWithinMinutes after
// the week began.
const noTeamLog = ({ data, now }: Context): Flag[] => {
  const time = now.toISOString();
  const late = Date.parse(mondayOf(time)) + THRESHOLDS.teamLogOpenWithinMinutes * MINUTE;
  if (logOf(data, time) || now.getTime() < late) return [];
  return [
    {
      flag: "No Team log",
      text: `This week's Team log, \`${titleOf(time)}\`, isn't open, so the runs due this week can't be noted, and none is counted as missed.`,
      links: [`https://github.com/${data.home}/actions/workflows/measurements.yml`],
    },
  ];
};

export const teamLog: Family<TeamLog> = {
  title: "The Team's runs",
  count: ({ context: { data, schedule, now }, repos, period }) => {
    if (!repos.includes(data.home)) return { bots: [] };
    const window = THRESHOLDS.teamLogNoteWithinMinutes * MINUTE;
    // A run due with no Team log open for its week had nowhere to be noted.
    const due = dueRuns(schedule, period.start, period.end).flatMap((run) => {
      const log = logOf(data, run.at);
      return log ? [{ ...run, notes: log.comments }] : [];
    });
    return {
      bots: Object.keys(schedule.routines).map((bot) => {
        const runs = due.filter((run) => run.bot === bot);
        // Noted by this bot, for this run, on its week's log, from when it
        // was due to the window's end.
        const noted = runs.filter(({ run, at, notes }) =>
          notes.some(({ body, created_at }) => {
            const after = Date.parse(created_at) - Date.parse(at);
            return (
              signature(body)?.toLowerCase() === bot &&
              runNoted(body)?.toLowerCase() === run.toLowerCase() &&
              after >= 0 &&
              after <= window
            );
          }),
        );
        return {
          bot,
          due: runs.length,
          ran: noted.length,
          missed: runs
            .filter((run) => !noted.includes(run) && Date.parse(run.at) + window <= now.getTime())
            .map(({ run, at }) => ({ run, at })),
        };
      }),
    };
  },
  numbers: ({ bots }) =>
    Object.fromEntries(
      bots.flatMap(({ bot, due, ran, missed }) => [
        [`${role(bot)} runs due`, due],
        [`${role(bot)} runs noted`, ran],
        [`${role(bot)} runs missed`, missed.length],
      ]),
    ),
  render: renderTeamLog,
  // From the 24 hours, so each missed run is flagged on one day only. Each
  // links the Team logs its runs were due on.
  flags: ({ day }, context) => [
    ...day.bots
      .filter(({ missed }) => missed.length > 0)
      .map(({ bot, missed }): Flag => ({
        flag: "Bot missing from the Team log",
        text:
          `${role(bot)} has no note on the Team log within ${THRESHOLDS.teamLogNoteWithinMinutes} minutes ` +
          `of ${missed.length} ${missed.length === 1 ? "run" : "runs"} it was due: ` +
          `${missed.map(({ run, at }) => `${run} at ${sast(at)}`).join(", ")}.`,
        links: [...new Set(missed.map(({ at }) => logOf(context.data, at)!.html_url))],
      })),
    ...noTeamLog(context),
  ],
};
