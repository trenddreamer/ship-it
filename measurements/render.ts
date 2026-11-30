// measurements.md: the Measurements for people (the Owner, Chief). The
// Flags come first, then each repo's section and the total, with each
// family's part in the order families.ts lists them, on a Monday the
// comparison of last week with the week before, and then the candidates for
// judgement. The numbers are measure's; nothing is counted here.
import { renderCandidates } from "./candidates/render.ts";
import type { Comparison } from "./comparison.ts";
import { families } from "./families.ts";
import type { Flag } from "./family.ts";
import type { Measurements, Section } from "./measure.ts";
import { TIME_ZONE as SAST } from "./sast.ts";

const dayName = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  weekday: "short",
  day: "numeric",
  month: "short",
});
const year = new Intl.DateTimeFormat("en-GB", { timeZone: SAST, year: "numeric" });
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: SAST,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// "Sun 29 Nov 05:00", in SAST. en-GB puts a comma after the weekday.
const when = (time: string): string => {
  const at = new Date(time);
  return `${dayName.format(at).replace(",", "")} ${clock.format(at)}`;
};

const intro = ({ now, periods }: Measurements): string => {
  const at = new Date(now);
  return (
    `Worked out on ${dayName.format(at).replace(",", "")} ${year.format(at)} at ${clock.format(at)} SAST, ` +
    `for the 24 hours from ${when(periods.day.start)} to ${when(periods.day.end)}, ` +
    `and the week so far from ${when(periods.week.start)}.`
  );
};

const flagLine = ({ flag, text, links }: Flag): string =>
  [`- **${flag}**: ${text}`, links.map((url, index) => `[${index + 1}](${url})`).join(", ")]
    .filter((part) => part !== "")
    .join(" ");

const section = (heading: string, { day, week }: Section): string[] => [
  `## ${heading}`,
  "",
  ...families().flatMap(([key, family]) => [
    `### ${family.title}`,
    "",
    ...family.render(day[key], week[key]),
    "",
  ]),
];

// The change from the week before to last week, to a tenth, as the minutes
// are. A rise has its sign.
const change = (weekBefore: number, lastWeek: number): string => {
  const by = Math.round((lastWeek - weekBefore) * 10) / 10;
  return by > 0 ? `+${by}` : `${by}`;
};

const compared = ({ lastWeek, weekBefore, measures }: Comparison): string[] => [
  "## Monday's comparison",
  "",
  `Last week, from ${when(lastWeek.start)} to ${when(lastWeek.end)}, against the week before, ` +
    `from ${when(weekBefore.start)}, for every repo together.`,
  "",
  ...[...new Set(measures.map(({ family }) => family))].flatMap((title) => [
    `### ${title}`,
    "",
    "| | Week before | Last week | Change |",
    "|---|---|---|---|",
    ...measures
      .filter(({ family }) => family === title)
      .map(
        ({ measure, weekBefore: before, lastWeek: last }) =>
          `| ${measure} | ${before} | ${last} | ${change(before, last)} |`,
      ),
    "",
  ]),
];

export const render = (measurements: Measurements): string =>
  [
    "# Measurements",
    "",
    intro(measurements),
    "",
    "## Flags",
    "",
    ...(measurements.flags.length === 0 ? ["None."] : measurements.flags.map(flagLine)),
    "",
    ...measurements.repos.flatMap(({ repo, ...counts }) => section(repo, counts)),
    ...section("All repos", measurements.total),
    ...(measurements.comparison ? compared(measurements.comparison) : []),
    "## Candidates",
    "",
    `For judgement, not counted: from ${when(measurements.periods.candidates.start)} to ${when(measurements.periods.candidates.end)}.`,
    "",
    ...renderCandidates(measurements.candidates),
  ].join("\n");
