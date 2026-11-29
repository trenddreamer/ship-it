// The Team's work (spec #118, #122): the Ideas Scout filed and what Lead
// made of them, the Designer's design Tickets and `DESIGN.md` PRs, and the
// Tickets waiting for Chief. Each is a list of links, so a number in the
// report leads to what it counts. Each counts in the repo it happened in:
// Ideas and Tickets in the Home repo, where they are filed, and PRs in the
// repo they merge into.
import { implementBranch } from "../../.sandcastle/agent-workflows/implement/branch.ts";
import type { Issue, IssueEvent, RepoData } from "../data.ts";
import type { Context, Family, Flag, Scope } from "../family.ts";
import { within } from "../periods.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderTeamWork } from "./render.ts";

export type TeamWork = {
  ideas: { filed: string[]; taken: string[]; declined: string[] };
  // `merged`: the Factory's PRs that closed a design Ticket.
  design: { filed: string[]; merged: string[] };
  // `DESIGN.md` PRs, which have no Ticket.
  designPrs: { opened: string[]; merged: string[] };
  // The Tickets at `ready-for-agent` when the Measurements were worked out:
  // how many wait now, not how many came in a period, so it is the same in
  // every period.
  readyQueue: string[];
};

const IDEA = "idea";
const READY = "ready-for-agent";

const hasLabel = (issue: Issue, name: string): boolean =>
  issue.labels.some((label) => label.name === name);

const labelEvent = (event: IssueEvent, action: string, name: string): boolean =>
  event.event === action && event.label?.name === name;

// One issue's events, oldest first: GitHub lists them newest first.
const byIssue = (events: IssueEvent[]): IssueEvent[][] => {
  const issues = new Map<number, IssueEvent[]>();
  for (const event of events.toSorted((a, b) => a.created_at.localeCompare(b.created_at)))
    issues.set(event.issue.number, [...(issues.get(event.issue.number) ?? []), event]);
  return [...issues.values()];
};

// When the issue was first labelled `name`.
const firstLabelled = (events: IssueEvent[], name: string): string | undefined =>
  events.find((event) => labelEvent(event, "labeled", name))?.created_at;

// An Idea turned into a Ticket: when both `idea` came off and
// `ready-for-agent` went on, whichever came second.
const taken = (events: IssueEvent[]): string | undefined => {
  const removed = events.find((event) => labelEvent(event, "unlabeled", IDEA))?.created_at;
  const ready = firstLabelled(events, READY);
  return removed && ready && (removed > ready ? removed : ready);
};

// An Idea declined: when it was first closed as not planned while labelled
// `idea`. With no `idea` event before the close in the data, its labels now
// say whether it was one.
const declined = (events: IssueEvent[], issue: Issue | undefined): string | undefined => {
  // Only a `closed` event carries how it closed the issue.
  const close = events.find((event) => event.state_reason === "not_planned");
  if (!close) return undefined;
  const last = events
    .filter((event) => event.created_at <= close.created_at && event.label?.name === IDEA)
    .at(-1);
  const wasIdea = last ? last.event === "labeled" : issue !== undefined && hasLabel(issue, IDEA);
  return wasIdea ? close.created_at : undefined;
};

const inScope = ({ context, repos }: Scope): RepoData[] =>
  context.data.repos.filter(({ repo }) => repos.includes(repo));

const homeIssues = (context: Context): Issue[] =>
  context.data.repos.find(({ repo }) => repo === context.data.home)?.issues ?? [];

const count = (scope: Scope): TeamWork => {
  const { period } = scope;
  const repos = inScope(scope);
  // The issues whose rule gives a time in the period.
  const at = (rule: (events: IssueEvent[], issue: Issue | undefined) => string | undefined) =>
    repos.flatMap(({ events, issues }) =>
      byIssue(events).flatMap((ofIssue) => {
        const { number, html_url } = ofIssue[0]!.issue;
        const time = rule(
          ofIssue,
          issues.find((issue) => issue.number === number),
        );
        return time && within(period, time) ? [html_url] : [];
      }),
    );
  const designTickets = new Set(
    homeIssues(scope.context)
      .filter((issue) => hasLabel(issue, "design"))
      .map(({ number }) => number),
  );
  const pulls = repos.flatMap(({ pulls: repoPulls }) => repoPulls);
  const designPrs = pulls.filter(
    (pull) => !implementBranch(pull.head.ref) && (pull.files ?? []).includes("DESIGN.md"),
  );
  const merged = (pull: { merged_at: string | null }): boolean =>
    pull.merged_at !== null && within(period, pull.merged_at);
  return {
    ideas: {
      filed: at((events) => firstLabelled(events, IDEA)),
      taken: at(taken),
      declined: at(declined),
    },
    design: {
      filed: at((events) => firstLabelled(events, "design")),
      merged: pulls
        .filter((pull) => {
          const branch = implementBranch(pull.head.ref);
          return branch !== undefined && designTickets.has(branch.ticket) && merged(pull);
        })
        .map(({ html_url }) => html_url),
    },
    designPrs: {
      opened: designPrs
        .filter((pull) => within(period, pull.created_at))
        .map(({ html_url }) => html_url),
      merged: designPrs.filter(merged).map(({ html_url }) => html_url),
    },
    readyQueue: repos.flatMap(({ issues }) =>
      issues
        .filter((issue) => issue.state === "open" && hasLabel(issue, READY))
        .map(({ html_url }) => html_url),
    ),
  };
};

// Each count over a period, as a number. The ready queue is left out: it is
// how many wait now, the same for any two weeks set side by side.
const numbers = ({ ideas, design, designPrs }: TeamWork): Record<string, number> => ({
  "Ideas filed": ideas.filed.length,
  "Ideas turned into Tickets": ideas.taken.length,
  "Ideas declined": ideas.declined.length,
  "Design Tickets filed": design.filed.length,
  "Design Tickets merged": design.merged.length,
  "DESIGN.md PRs opened": designPrs.opened.length,
  "DESIGN.md PRs merged": designPrs.merged.length,
});

// The ready queue, in every repo, under THRESHOLDS.readyQueue.under or over
// THRESHOLDS.readyQueue.over.
const flags = ({ day }: { day: TeamWork }): Flag[] => {
  const size = day.readyQueue.length;
  const { under, over } = THRESHOLDS.readyQueue;
  const why =
    size < under
      ? `under ${under}: the Factory is running dry`
      : size > over
        ? `over ${over}: more than two days' work`
        : undefined;
  return why
    ? [
        {
          flag: "Ready queue",
          text: `${size} Tickets wait at \`${READY}\`, ${why}.`,
          links: day.readyQueue,
        },
      ]
    : [];
};

export const teamWork: Family<TeamWork> = {
  title: "The Team's work",
  count,
  numbers,
  render: renderTeamWork,
  flags,
};
