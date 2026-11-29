// The Team's schedule against the Team log (spec #118): when each bot was
// due to run, by docs/team/schedule.yml, and whether it noted the run on the
// week's Team log, signed `— <Role> (Marketplace Team)`. A bot with nothing
// to do leaves no other trace, so a missing note is how a stopped bot shows.
import type { Family, Flag } from "../family.ts";
import { dueRuns } from "../schedule-times.ts";
import { runNoted, signature } from "../team-comments.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderTeamLog } from "./render.ts";

const MINUTE = 60 * 1000;

// A run due with no note in time. `at` is when it was due.
export type MissedRun = { run: string; at: string };

// One bot's runs due in the period. A run whose hour is not yet over is in
// `due` but neither `ran` nor `missed`.
export type BotRuns = { bot: string; due: number; ran: number; missed: MissedRun[] };

// In the order of the schedule's routines. Empty for a repo other than the
// Home repo, where the Team log is.
export type TeamLog = { bots: BotRuns[] };

// "Tue 1 Dec 06:00", in SAST.
const when = (time: string): string =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Johannesburg",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date(time))
    .replace(",", "");

const role = (bot: string): string => bot.charAt(0).toUpperCase() + bot.slice(1);

export const teamLog: Family<TeamLog> = {
  title: "The Team's runs",
  count: ({ context: { data, schedule, now }, repos, period }) => {
    if (!repos.includes(data.home)) return { bots: [] };
    // Only the Home repo has Team logs.
    const logs = data.repos.flatMap(({ teamLogs }) => teamLogs);
    const notes = logs.flatMap(({ comments }) => comments);
    const window = THRESHOLDS.teamLogNoteWithinMinutes * MINUTE;
    // A run due before the first Team log was opened had nowhere to be noted.
    const due = dueRuns(schedule, period.start, period.end).filter(({ at }) =>
      logs.some(({ created_at }) => Date.parse(created_at) <= Date.parse(at)),
    );
    return {
      bots: Object.keys(schedule.routines).map((bot) => {
        const runs = due.filter((run) => run.bot === bot);
        // Noted by this bot, for this run, from when it was due to the
        // window's end.
        const noted = runs.filter(({ run, at }) =>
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
  // From the 24 hours, so each missed run is flagged on one day only.
  flags: ({ day }, { data }) => {
    const links = data.repos.flatMap(({ teamLogs }) => teamLogs.map(({ html_url }) => html_url));
    return day.bots
      .filter(({ missed }) => missed.length > 0)
      .map(({ bot, missed }): Flag => ({
        flag: "Bot missing from the Team log",
        text:
          `${role(bot)} has no note on the Team log within ${THRESHOLDS.teamLogNoteWithinMinutes} minutes ` +
          `of ${missed.length} ${missed.length === 1 ? "run" : "runs"} it was due: ` +
          `${missed.map(({ run, at }) => `${run} at ${when(at)}`).join(", ")}.`,
        links,
      }));
  },
};
