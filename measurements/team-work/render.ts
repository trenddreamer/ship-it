// The Team's work's part of a section of measurements.md.
import type { TeamWork } from "./team-work.ts";

const ROWS: [string, (counts: TeamWork) => string[]][] = [
  ["Ideas filed", ({ ideas }) => ideas.filed],
  ["Ideas turned into Tickets", ({ ideas }) => ideas.taken],
  ["Ideas declined", ({ ideas }) => ideas.declined],
  ["Design Tickets filed", ({ design }) => design.filed],
  ["Design Tickets merged", ({ design }) => design.merged],
  ["`DESIGN.md` PRs opened", ({ designPrs }) => designPrs.opened],
  ["`DESIGN.md` PRs merged", ({ designPrs }) => designPrs.merged],
];

// The ready queue is how many wait now, not a count over a period, so it
// has a line of its own under the table.
export const renderTeamWork = (day: TeamWork, week: TeamWork): string[] => [
  "| | 24 hours | Week so far |",
  "|---|---|---|",
  ...ROWS.map(([name, of]) => `| ${name} | ${of(day).length} | ${of(week).length} |`),
  "",
  `Tickets waiting at \`ready-for-agent\` now: ${day.readyQueue.length}.`,
];
