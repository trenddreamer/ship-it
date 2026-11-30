// The Factory runs' part of a section of measurements.md.
import type { FactoryRuns, FailedRun, Kind } from "./factory-runs.ts";

const KIND_NAMES: Record<Kind, string> = {
  explore: "Explore",
  implement: "Implement",
  review: "Review",
};

const kindCell = ({ runs, failed, minutes }: FactoryRuns["kinds"][Kind]): string =>
  `${runs} (${failed} failed), ${minutes} min`;

const link = ({ run, comment }: FailedRun): string =>
  comment ? `[run](${run}) ([Ticket](${comment}))` : `[run](${run})`;

const failures = (heading: string, counts: FactoryRuns): string[] =>
  counts.failures.length === 0
    ? [`${heading}: none.`]
    : [
        `${heading}:`,
        "",
        ...counts.failures.map(
          ({ cause, runs }) => `- \`${cause}\`: ${runs.length}, ${runs.map(link).join(", ")}`,
        ),
      ];

export const renderFactoryRuns = (day: FactoryRuns, week: FactoryRuns): string[] => [
  "| | 24 hours | Week so far |",
  "|---|---|---|",
  ...(Object.keys(KIND_NAMES) as Kind[]).map(
    (kind) =>
      `| ${KIND_NAMES[kind]} | ${kindCell(day.kinds[kind])} | ${kindCell(week.kinds[kind])} |`,
  ),
  `| Every workflow's minutes | ${day.minutes} min | ${week.minutes} min |`,
  "",
  ...failures("Failures by cause in the 24 hours", day),
  "",
  ...failures("Failures by cause in the week so far", week),
];
