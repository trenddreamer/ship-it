// Usage: GH_TOKEN=… node measurements/check-team-log.ts <schedule.json> <owner/home-repo>
//
// The Team's runs so far today: from the latest 05:00 (where the daily
// Measurements stop) to now, counted by the Team log family's own rule, with
// its Flags. Then every note on the Team logs in that time, as the rule
// reads it (who signed it, which run it names), so a note that matched
// nothing shows why. For the `team-check` skill. It only does I/O: the rules
// are in team-log/team-log.ts and team-comments.ts, with their tests.
import * as fs from "node:fs";
import { emptyRepo, type Comment, type TeamLogIssue } from "./data.ts";
import { periods } from "./periods.ts";
import { sast } from "./sast.ts";
import { parseSchedule } from "./schedule.ts";
import { dueRuns } from "./schedule-times.ts";
import { runNoted, signature } from "./team-comments.ts";
import { teamLog } from "./team-log/team-log.ts";

const [scheduleFile, home] = process.argv.slice(2);
const token = process.env.GH_TOKEN;
if (!scheduleFile || !home || !token) {
  console.error("Usage: GH_TOKEN=… node check-team-log.ts <schedule.json> <owner/home-repo>");
  process.exit(1);
}

// Every page of a list from the REST API.
const list = async <T>(path: string): Promise<T[]> => {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const separator = path.includes("?") ? "&" : "?";
    const response = await fetch(
      `https://api.github.com/${path}${separator}per_page=100&page=${page}`,
      { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } },
    );
    if (!response.ok) throw new Error(`GET ${path}: ${response.status} ${await response.text()}`);
    const batch = (await response.json()) as T[];
    items.push(...batch);
    if (batch.length < 100) return items;
  }
};

const now = new Date();
const start = periods(now).day.end;
const today = { start, end: now.toISOString() };

// The Team logs touched today, which holds this week's and, on a Monday
// morning, last week's.
const issues = await list<Omit<TeamLogIssue, "comments">>(
  `repos/${home}/issues?labels=team-log&state=all&since=${encodeURIComponent(start)}`,
);
const teamLogs: TeamLogIssue[] = [];
for (const { number, title, html_url, created_at } of issues)
  teamLogs.push({
    number,
    title,
    html_url,
    created_at,
    comments: await list<Comment>(`repos/${home}/issues/${number}/comments`),
  });

const schedule = parseSchedule(JSON.parse(fs.readFileSync(scheduleFile, "utf8")));
const context = {
  data: { home, repos: [{ ...emptyRepo(home), teamLogs }] },
  schedule,
  now,
  periods: periods(now),
};
const runs = teamLog.count({ context, repos: [home], period: today });

console.log(`# The Team's runs from ${sast(today.start)} to ${sast(today.end)}\n`);
console.log("## Flags\n");
const flags = teamLog.flags!({ day: runs, week: runs }, context);
for (const { flag, text, links } of flags) console.log(`- **${flag}**: ${text} ${links.join(" ")}`);
if (flags.length === 0) console.log("None.");

console.log("\n## Each bot\n");
console.log("| Bot | Due | Noted | Missed | Hour not over yet |\n|---|---|---|---|---|");
for (const { bot, due, ran, missed } of runs.bots)
  console.log(`| ${bot} | ${due} | ${ran} | ${missed.length} | ${due - ran - missed.length} |`);

// The table counts only runs due while their week's Team log was open.
console.log(
  "\n## Runs due, by schedule.yml (counted above only once the week's Team log was open)\n",
);
for (const { bot, run, at } of dueRuns(schedule, today.start, today.end))
  console.log(`- ${sast(at)}: ${bot}, ${run}`);

console.log("\n## Notes, as the rule reads them\n");
for (const { title, html_url, comments } of teamLogs)
  for (const { body, created_at, html_url: url } of comments.filter(
    (comment) => comment.created_at >= today.start,
  ))
    console.log(
      `- ${sast(created_at)} on "${title}" (${html_url}): signed ${signature(body) ?? "by no one"}, ` +
        `run ${runNoted(body) ? `"${runNoted(body)}"` : "not named"}. ${url}`,
    );
