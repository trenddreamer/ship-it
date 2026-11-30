// The slots and usage limits' part of a section of measurements.md.
import type { Limit, Slots, Start } from "./slots.ts";

const name = (url: string): string => `#${url.split("/").at(-1)}`;

const link = (start: Start): string =>
  `[${name(start.ticket)}](${start.comment ?? start.ticket})${start.retry ? " (retry)" : ""}`;

const retries = (starts: Start[]): number => starts.filter(({ retry }) => retry).length;

const inSlots = (counts: Slots): string => {
  const starts = counts.slots.flatMap((slot) => slot.starts);
  return `${starts.length} (${retries(starts)} retries)`;
};

const limitsOf = (counts: Slots, kinds: Limit["kind"][]): number =>
  counts.limits.filter(({ kind }) => kinds.includes(kind)).length;

const list = (heading: string, lines: string[]): string[] =>
  lines.length === 0 ? [`${heading}: none.`] : [`${heading}:`, "", ...lines];

const details = (period: string, counts: Slots): string[] => [
  ...list(
    `Starts by slot in ${period}`,
    counts.slots.map(
      ({ slot, budget, tickets, starts }) =>
        `- ${slot}, budget ${budget}: ${tickets} Tickets, ${starts.map(link).join(", ")}`,
    ),
  ),
  "",
  ...list(`Outside a slot, or over its budget, in ${period}`, [
    ...counts.outside.map((start) => `- Outside a slot: ${link(start)}`),
    ...counts.overBudget.map((start) => `- Over the ${start.slot} slot's budget: ${link(start)}`),
  ]),
  "",
  ...list(
    `Usage limits in ${period}`,
    counts.limits.map(
      (limit) =>
        `- ${limit.kind}, [${name(limit.ticket)}](${limit.comment ?? limit.ticket}), ${limit.slot ? `in the ${limit.slot} slot` : "outside a slot"}`,
    ),
  ),
];

export const renderSlots = (day: Slots, week: Slots): string[] => [
  "| | 24 hours | Week so far |",
  "|---|---|---|",
  `| Started by Chief in a slot | ${inSlots(day)} | ${inSlots(week)} |`,
  `| Started outside a slot | ${day.outside.length} | ${week.outside.length} |`,
  `| Started over a slot's budget | ${day.overBudget.length} | ${week.overBudget.length} |`,
  `| Started by the Owner, in no slot | ${day.byOwner.length} | ${week.byOwner.length} |`,
  `| Five-hour limits | ${limitsOf(day, ["five-hour"])} | ${limitsOf(week, ["five-hour"])} |`,
  `| Weekly limits | ${limitsOf(day, ["weekly"])} | ${limitsOf(week, ["weekly"])} |`,
  `| Other limits | ${limitsOf(day, ["other", "unknown"])} | ${limitsOf(week, ["other", "unknown"])} |`,
  "",
  ...details("the 24 hours", day),
  "",
  ...details("the week so far", week),
];
