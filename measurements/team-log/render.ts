// The Team's runs' part of a section of measurements.md.
import type { BotRuns, TeamLog } from "./team-log.ts";

const SAST = "Africa/Johannesburg";
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const cells = (runs: BotRuns | undefined): string =>
  runs ? `${runs.due} | ${runs.ran} | ${runs.missed.length}` : "0 | 0 | 0";

const missedList = (heading: string, { bots }: TeamLog): string[] => {
  const runs = bots.flatMap(({ bot, missed }) =>
    missed.map(
      ({ run, at }) => `- ${bot}: ${run}, due ${when.format(new Date(at)).replace(",", "")}`,
    ),
  );
  return runs.length === 0 ? [`${heading}: none.`] : [`${heading}:`, "", ...runs];
};

export const renderTeamLog = (day: TeamLog, week: TeamLog): string[] =>
  week.bots.length === 0
    ? ["Counted in the Home repo's section, where the Team log is."]
    : [
        "| Bot | Due, 24 hours | Ran | Missed | Due, week so far | Ran | Missed |",
        "|---|---|---|---|---|---|---|",
        ...week.bots.map(
          (runs) =>
            `| ${runs.bot} | ${cells(day.bots.find(({ bot }) => bot === runs.bot))} | ${cells(runs)} |`,
        ),
        "",
        ...missedList("Missed in the 24 hours", day),
        "",
        ...missedList("Missed in the week so far", week),
      ];
