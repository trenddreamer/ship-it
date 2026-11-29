// Slots and usage limits (spec #118, #121): the Tickets started in each
// slot, and what was started outside a slot or over its budget; and each
// time Claude's usage limit stopped the Factory, with its slot and kind.
import { STATUS_MARKER } from "../../.sandcastle/agent-workflows/shared/status-comment.ts";
import { type LimitKind, limitKind } from "../../.sandcastle/agent-workflows/shared/usage-limit.ts";
import type { Comment, IssueEvent } from "../data.ts";
import type { Context, Family, Flag, Scope } from "../family.ts";
import { within } from "../periods.ts";
import { type SlotTime, sast, slotOf } from "../schedule-times.ts";
import { signature, startOrRetry } from "../team-comments.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderSlots } from "./render.ts";

// A Ticket started: its run label put on by the Owner's account. `comment`
// is Chief's `Started:` or `Retry:` for it.
export type Start = { ticket: string; label: string; at: string; retry: boolean; comment?: string };

// One slot on one day, with what was started in it.
export type SlotStarts = {
  slot: string;
  start: string;
  budget: number;
  // How many Tickets were started: one started twice counts once.
  tickets: number;
  starts: Start[];
};

// Claude's usage limit, when the Factory put `agent:limit` on a Ticket.
// `kind` is from Claude's message, quoted in the Factory's comment
// (`comment`); "unknown" when no comment quotes it.
export type Limit = {
  ticket: string;
  at: string;
  kind: LimitKind | "unknown";
  slot: string | null;
  comment?: string;
};

export type Slots = {
  // Chief's starts, by slot, the earliest slot first.
  slots: SlotStarts[];
  // Chief's starts outside every slot.
  outside: Start[];
  // Chief's starts of a Ticket past its slot's budget.
  overBudget: (Start & { slot: string })[];
  // Starts by the Owner's account that Chief didn't note: the Owner's own.
  // They belong to no slot. (Feedback's are its App's, so not starts.)
  byOwner: Start[];
  limits: Limit[];
};

// The labels that start a Factory run on a Ticket. Chief's retry of a
// review starts one too (chief.md, "Unstick work").
const START_LABELS = ["agent:explore", "agent:implement", "agent:implement-spec"];
const RETRY_LABELS = [...START_LABELS, "agent:review"];

// How far apart Chief's label and its comment may be. It comments seconds
// after putting the label on.
const CHIEF_NOTE_MS = 10 * 60 * 1000;
// How far the Factory's comment quoting the limit may be from its label.
const LIMIT_COMMENT_MS = 30 * 60 * 1000;

// `agent:limit` began with #96, on 29 Nov 2026. A run stopped by the limit
// before then wasn't labelled, so limits are counted only from then.
const LIMITS_BEGAN = Date.parse("2026-11-29T00:00:00+02:00");

const ticketUrl = (repo: string, number: number): string =>
  `https://github.com/${repo}/issues/${number}`;

// The issue or pull request a comment is on, from its link.
const onIssue = (comment: Comment, number: number): boolean =>
  comment.html_url.match(/\/(?:issues|pull)\/(\d+)#/)?.[1] === String(number);

const near = (a: string, b: string, ms: number): number | undefined => {
  const apart = Math.abs(Date.parse(a) - Date.parse(b));
  return apart <= ms ? apart : undefined;
};

type Labelled = { repo: string; event: IssueEvent; label: string };

const labelled = (context: Context, name: (label: string) => boolean): Labelled[] =>
  context.data.repos.flatMap(({ repo, events }) =>
    events.flatMap((event) => {
      const label = event.event === "labeled" ? event.label?.name : undefined;
      return label && name(label) ? [{ repo, event, label }] : [];
    }),
  );

const commentsOf = (context: Context, repo: string): Comment[] =>
  context.data.repos.find((data) => data.repo === repo)?.comments ?? [];

type Started = Start & { repo: string; chief: boolean; slot?: SlotTime };

// Every start by the Owner's account, in any period, with Chief's note when
// there is one.
const starts = (context: Context): Started[] => {
  const owner = context.data.home.split("/")[0];
  return labelled(context, (label) => RETRY_LABELS.includes(label))
    .filter(({ event }) => event.actor?.login === owner)
    .flatMap(({ repo, event, label }) => {
      const note = commentsOf(context, repo).find(
        (comment) =>
          onIssue(comment, event.issue.number) &&
          signature(comment.body) === "Chief" &&
          startOrRetry(comment.body)?.label === label &&
          near(comment.created_at, event.created_at, CHIEF_NOTE_MS) !== undefined,
      );
      if (!note && !START_LABELS.includes(label)) return [];
      const start: Started = {
        repo,
        ticket: ticketUrl(repo, event.issue.number),
        label,
        at: event.created_at,
        retry: note ? startOrRetry(note.body)!.retry : false,
        chief: note !== undefined,
      };
      if (note) {
        start.comment = note.html_url;
        start.slot = slotOf(context.schedule, event.created_at);
      }
      return [start];
    })
    .toSorted((a, b) => a.at.localeCompare(b.at));
};

// The Tickets each slot started past its budget, from every repo's starts:
// one subscription pays for them all.
const overBudget = (chief: Started[]): Set<Started> => {
  const over = new Set<Started>();
  const tickets = new Map<string, string[]>();
  for (const start of chief) {
    if (!start.slot) continue;
    const started = tickets.get(start.slot.start) ?? [];
    if (!started.includes(start.ticket)) started.push(start.ticket);
    tickets.set(start.slot.start, started);
    if (started.indexOf(start.ticket) >= start.slot.budget) over.add(start);
  }
  return over;
};

const startOf = ({ ticket, label, at, retry, comment }: Started): Start =>
  comment ? { ticket, label, at, retry, comment } : { ticket, label, at, retry };

const bySlot = (chief: Started[]): SlotStarts[] => {
  const slots = new Map<string, SlotStarts>();
  for (const start of chief) {
    const { slot } = start;
    if (!slot) continue;
    const entry = slots.get(slot.start) ?? {
      slot: sast(slot.start),
      start: slot.start,
      budget: slot.budget,
      tickets: 0,
      starts: [],
    };
    entry.starts.push(startOf(start));
    entry.tickets = new Set(entry.starts.map(({ ticket }) => ticket)).size;
    slots.set(slot.start, entry);
  }
  return [...slots.values()];
};

const limits = (context: Context, { repos, period }: Scope): Limit[] =>
  labelled(context, (label) => label === "agent:limit")
    .filter(
      ({ repo, event }) =>
        repos.includes(repo) &&
        within(period, event.created_at) &&
        Date.parse(event.created_at) >= LIMITS_BEGAN,
    )
    .map(({ repo, event }) => {
      const quoted = commentsOf(context, repo)
        .filter(
          (comment) =>
            onIssue(comment, event.issue.number) &&
            comment.body.includes(STATUS_MARKER) &&
            limitKind(comment.body) !== null &&
            near(comment.created_at, event.created_at, LIMIT_COMMENT_MS) !== undefined,
        )
        .toSorted(
          (a, b) =>
            near(a.created_at, event.created_at, LIMIT_COMMENT_MS)! -
            near(b.created_at, event.created_at, LIMIT_COMMENT_MS)!,
        )[0];
      const slot = slotOf(context.schedule, event.created_at);
      const limit: Limit = {
        ticket: ticketUrl(repo, event.issue.number),
        at: event.created_at,
        kind: quoted ? limitKind(quoted.body)! : "unknown",
        slot: slot ? sast(slot.start) : null,
      };
      if (quoted) limit.comment = quoted.html_url;
      return limit;
    })
    .toSorted((a, b) => a.at.localeCompare(b.at));

const count = (scope: Scope): Slots => {
  const { context, repos, period } = scope;
  const all = starts(context);
  const over = overBudget(all.filter(({ chief }) => chief));
  const inScope = all.filter(({ repo, at }) => repos.includes(repo) && within(period, at));
  const chief = inScope.filter((start) => start.chief);
  return {
    slots: bySlot(chief),
    outside: chief.filter(({ slot }) => !slot).map(startOf),
    overBudget: chief
      .filter((start) => over.has(start))
      .map((start) => ({ ...startOf(start), slot: sast(start.slot!.start) })),
    byOwner: inScope.filter((start) => !start.chief).map(startOf),
    limits: limits(context, scope),
  };
};

const KIND_TEXT: Record<Limit["kind"], string> = {
  "five-hour": "five-hour limit",
  weekly: "weekly limit",
  other: "usage limit",
  unknown: "usage limit",
};

const ticketName = (url: string): string => `#${url.split("/").at(-1)}`;

// In the 24 hours, from every repo: each usage limit hit, the starts
// outside a slot, and each slot that went over its budget.
const flags = ({ day }: { day: Slots }): Flag[] => [
  ...(day.limits.length >= THRESHOLDS.usageLimits
    ? day.limits.map((limit) => ({
        flag: "Usage limit hit",
        text: `Claude's ${KIND_TEXT[limit.kind]} stopped ${ticketName(limit.ticket)} at ${sast(limit.at)} SAST, ${limit.slot ? `in the ${limit.slot} slot` : "outside a slot"}.`,
        links: [limit.comment ?? limit.ticket],
      }))
    : []),
  ...(day.outside.length >= THRESHOLDS.startsOutsideSlot
    ? [
        {
          flag: "Started outside a slot",
          text: `${day.outside.length} started outside a slot: ${day.outside.map((start) => `${ticketName(start.ticket)} at ${sast(start.at)}`).join(", ")}.`,
          links: day.outside.map((start) => start.comment ?? start.ticket),
        },
      ]
    : []),
  ...day.slots.flatMap(({ slot, budget }) => {
    const over = day.overBudget.filter((start) => start.slot === slot);
    return over.length >= THRESHOLDS.startsOverBudget
      ? [
          {
            flag: "Over a slot's budget",
            text: `The ${slot} slot, with a budget of ${budget}, started more: ${[...new Set(over.map((start) => ticketName(start.ticket)))].join(", ")}.`,
            links: over.map((start) => start.comment ?? start.ticket),
          },
        ]
      : [];
  }),
];

const limitsOf = ({ limits: hit }: Slots, kinds: Limit["kind"][]): number =>
  hit.filter(({ kind }) => kinds.includes(kind)).length;

// For Monday's comparison.
const numbers = (counts: Slots): Record<string, number> => {
  const inSlots = counts.slots.flatMap(({ starts: started }) => started);
  return {
    "Started by Chief in a slot": inSlots.length,
    "Retries in a slot": inSlots.filter(({ retry }) => retry).length,
    "Started outside a slot": counts.outside.length,
    "Started over a slot's budget": counts.overBudget.length,
    "Started by the Owner, in no slot": counts.byOwner.length,
    "Five-hour limits": limitsOf(counts, ["five-hour"]),
    "Weekly limits": limitsOf(counts, ["weekly"]),
    "Other limits": limitsOf(counts, ["other", "unknown"]),
  };
};

export const slots: Family<Slots> = {
  title: "Slots and usage limits",
  count,
  numbers,
  render: renderSlots,
  flags,
};
