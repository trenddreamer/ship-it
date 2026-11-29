// The merge step's part of a section of measurements.md.
import type { InspectorWait, MergeStep, RedCi } from "./merge-step.ts";

const hours = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

const longest = ({ waits }: MergeStep): string =>
  waits.length === 0 ? "none" : hours(Math.max(...waits.map(({ minutes }) => minutes)));

const wait = ({ pr, verdict, decision, decided, minutes }: InspectorWait): string =>
  `- [#${pr.split("/").pop()}](${pr}): ${hours(minutes)}, [verdict](${verdict}) to [${decided}](${decision})`;

const red = ({ pr, verdict, sha, checks }: RedCi): string =>
  `- [#${pr.split("/").pop()}](${pr}): [verdict](${verdict}) on \`${sha}\`, ${checks
    .map((check, n) => `[failed check ${n + 1}](${check})`)
    .join(", ")}`;

const list = <T>(heading: string, items: T[], line: (item: T) => string): string[] =>
  items.length === 0 ? [`${heading}: none.`] : [`${heading}:`, "", ...items.map(line)];

export const renderMergeStep = (day: MergeStep, week: MergeStep): string[] => [
  "| | 24 hours | Week so far |",
  "|---|---|---|",
  `| Pull requests merged | ${day.merged} | ${week.merged} |`,
  `| Waits for Inspector ended | ${day.waits.length} | ${week.waits.length} |`,
  `| Longest wait for Inspector | ${longest(day)} | ${longest(week)} |`,
  `| Passing verdicts on red CI | ${day.redCi.length} | ${week.redCi.length} |`,
  `| Passing verdicts not judged (no CI section) | ${day.notJudged} | ${week.notJudged} |`,
  "",
  ...list("Waits for Inspector in the week so far", week.waits, wait),
  "",
  ...list("Passing verdicts on red CI in the week so far", week.redCi, red),
];
