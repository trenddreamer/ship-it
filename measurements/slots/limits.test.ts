import { describe, expect, it } from "vitest";
import type { Comment, IssueEvent } from "../data.ts";
import { HOME, fixture, flagged, measureAt, repo } from "../test-data.ts";

// No run has been labelled `agent:limit` yet, so every case here is made
// up from real shapes: the Factory's label on #84 when Claude's five-hour
// limit stopped its implement run on 28 Nov 2026, renamed to `agent:limit`
// as #96 now labels it, and the Factory's status comment on that run.
const EVENTS = fixture<IssueEvent[]>("slots/fixtures/label-events.json");
const STOPPED = EVENTS.find(
  ({ issue, label }) => issue.number === 84 && label?.name === "agent:blocked",
)!;
const STATUS = fixture<Comment>("slots/fixtures/status-comment-84.json");

const FIVE_HOUR = "You've hit your 5-hour limit · resets 9:10pm (UTC)";
const WEEKLY = "You’ve hit your weekly limit · resets Dec 3, 9am (Africa/Johannesburg)";

const TICKET = `https://github.com/${HOME}/issues/84`;

const labelledAt = (at: string): IssueEvent => ({
  ...STOPPED,
  created_at: at,
  label: { name: "agent:limit" },
});

// The Factory's comment on an implement run Claude's limit stopped, as
// factory-implement.yml words it.
const quoting = (message: string, at: string, change: Partial<Comment> = {}): Comment => ({
  ...STATUS,
  created_at: at,
  body: STATUS.body.replace(
    " Re-add",
    ` Claude's usage limit stopped it: "${message}". Labelled \`agent:limit\`. Re-add`,
  ),
  ...change,
});

const later = (at: string, seconds: number): string =>
  new Date(Date.parse(at) + seconds * 1000).toISOString();

// Tuesday 1 Dec 2026, 17:40 SAST.
const TUESDAY = "2026-12-01T15:40:00Z";
// Wednesday 2 Dec, 05:30 SAST: the 24 hours are Tuesday's.
const WEDNESDAY_MORNING = "2026-12-02T03:30:00Z";

// Measures with only the usage-limit Flags: an empty repo raises the ready
// queue's Flag too, which no case here is about.
const limitsAt = (now: string, events: IssueEvent[], comments: Comment[] = []) => {
  const measurements = measureAt(now, { home: repo(HOME, { events, comments }) });
  return { ...measurements, flags: flagged(measurements, "Usage limit hit") };
};

describe("usage limits hit", () => {
  it("counts a limit hit at 17:40 on a Tuesday in Tuesday's 17:00 slot, and flags it", () => {
    const status = quoting(FIVE_HOUR, later(TUESDAY, 1));
    const { total, flags } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], [status]);

    expect(total.day.slots.limits).toEqual([
      {
        ticket: TICKET,
        at: TUESDAY,
        kind: "five-hour",
        slot: "Tue 1 Dec 17:00",
        comment: STATUS.html_url,
      },
    ]);
    expect(flags).toEqual([
      {
        flag: "Usage limit hit",
        text: "Claude's five-hour limit stopped #84 at Tue 1 Dec 17:40 SAST, in the Tue 1 Dec 17:00 slot.",
        links: [STATUS.html_url],
      },
    ]);
  });

  it("tells a weekly limit from Claude's quoted message", () => {
    const status = quoting(WEEKLY, later(TUESDAY, 1));
    const { total, flags } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], [status]);

    expect(total.day.slots.limits[0]?.kind).toBe("weekly");
    expect(flags[0]?.text).toMatch(/^Claude's weekly limit stopped #84/);
  });

  it("flags a limit hit outside a slot", () => {
    // Tuesday 1 Dec, 15:00 SAST.
    const at = "2026-12-01T13:00:00Z";
    const { total, flags } = limitsAt(WEDNESDAY_MORNING, [labelledAt(at)]);

    expect(total.day.slots.limits).toEqual([{ ticket: TICKET, at, kind: "unknown", slot: null }]);
    expect(flags).toEqual([
      {
        flag: "Usage limit hit",
        text: "Claude's usage limit stopped #84 at Tue 1 Dec 15:00 SAST, outside a slot.",
        links: [TICKET],
      },
    ]);
  });

  it.each([
    ["no comment quotes it", []],
    [
      "only Chief quotes it, in a comment of its own",
      [{ body: `Held: "${FIVE_HOUR}".\n\n— Chief (Marketplace Team)` }],
    ],
    [
      "the Factory's comment is on another Ticket",
      [{ html_url: STATUS.html_url.replace("/84#", "/86#") }],
    ],
    ["the Factory's comment is half an hour and more away", [{ created_at: later(TUESDAY, 1801) }]],
    ["the Factory's comment is from long before", [{ created_at: later(TUESDAY, -1801) }]],
  ])("doesn't know the kind when %s", (_, changes: Partial<Comment>[]) => {
    const comments = changes.map((change) => quoting(FIVE_HOUR, later(TUESDAY, 1), change));
    const { total } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], comments);

    expect(total.day.slots.limits).toEqual([
      { ticket: TICKET, at: TUESDAY, kind: "unknown", slot: "Tue 1 Dec 17:00" },
    ]);
  });

  it("reads the Factory's comment nearest the label, half an hour away at most", () => {
    const comments = [
      quoting(WEEKLY, later(TUESDAY, 1500), { html_url: `${TICKET}#issuecomment-2` }),
      quoting(FIVE_HOUR, later(TUESDAY, -60), { html_url: `${TICKET}#issuecomment-1` }),
      quoting(WEEKLY, later(TUESDAY, 1800), { html_url: `${TICKET}#issuecomment-3` }),
    ];
    const { total } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], comments);

    expect(total.day.slots.limits[0]).toMatchObject({
      kind: "five-hour",
      comment: `${TICKET}#issuecomment-1`,
    });
  });

  it("counts limits only from 29 Nov 2026, when agent:limit began", () => {
    // Saturday 28 Nov, 23:59 SAST, and Sunday 29 Nov, 00:00 SAST.
    const events = [labelledAt("2026-11-28T21:59:59Z"), labelledAt("2026-11-28T22:00:00Z")];
    const { total, flags } = limitsAt("2026-11-29T03:30:00Z", events);

    expect(total.week.slots.limits.map(({ at }) => at)).toEqual(["2026-11-28T22:00:00Z"]);
    expect(flags).toHaveLength(1);
  });

  it("counts only the agent:limit label, in the period", () => {
    const events = [
      { ...labelledAt(TUESDAY), label: { name: "agent:blocked" } },
      { ...labelledAt(TUESDAY), event: "unlabeled" },
      // Monday 30 Nov, 17:40 SAST: in the week, not the 24 hours.
      labelledAt("2026-11-30T15:40:00Z"),
      labelledAt(TUESDAY),
    ];
    const { total, flags } = limitsAt(WEDNESDAY_MORNING, events);

    expect(total.day.slots.limits.map(({ at }) => at)).toEqual([TUESDAY]);
    expect(total.week.slots.limits.map(({ at }) => at)).toEqual(["2026-11-30T15:40:00Z", TUESDAY]);
    expect(flags).toHaveLength(1);
  });

  it("names a limit Claude calls neither five-hour nor weekly a usage limit", () => {
    const status = quoting("You've hit your Opus limit · resets 4pm (UTC)", later(TUESDAY, 1));
    const { total, flags } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], [status]);

    expect(total.day.slots.limits[0]?.kind).toBe("other");
    expect(flags[0]?.text).toMatch(/^Claude's usage limit stopped #84/);
  });

  it("reads only the Factory's comments that quote a limit", () => {
    // The Factory's comment on the run before, with no limit in it.
    const comments = [
      quoting(FIVE_HOUR, later(TUESDAY, 600), { html_url: `${TICKET}#issuecomment-2` }),
      { ...STATUS, created_at: TUESDAY, html_url: `${TICKET}#issuecomment-1` },
    ];
    const { total } = limitsAt(WEDNESDAY_MORNING, [labelledAt(TUESDAY)], comments);

    expect(total.day.slots.limits[0]?.comment).toBe(`${TICKET}#issuecomment-2`);
  });
});

// Sunday 29 Nov 2026 at the hour given, in UTC.
const at = (hour: number): string => `2026-11-29T${hour}:00:00Z`;

// The Factory's comment quoting the message, on Ticket #<hour>.
const onTicket = (hour: number, message: string): Comment =>
  quoting(message, at(hour), {
    html_url: `https://github.com/${HOME}/issues/${hour}#issuecomment-${hour}`,
  });

describe("Monday's comparison of usage limits", () => {
  it("counts each kind apart", () => {
    // Made up: last week (23 to 29 Nov 2026), from Sunday 29 Nov, when
    // agent:limit began: two five-hour limits, a weekly one, one Claude
    // names otherwise, and one with no comment.
    const events = [10, 11, 12, 13, 14].map((hour) => ({
      ...labelledAt(at(hour)),
      issue: { number: hour, html_url: `https://github.com/${HOME}/issues/${hour}` },
    }));
    const comments = [
      onTicket(10, FIVE_HOUR),
      onTicket(11, FIVE_HOUR),
      onTicket(12, WEEKLY),
      onTicket(13, "You've hit your Opus limit"),
    ];
    const { comparison } = limitsAt("2026-11-30T03:30:00Z", events, comments);

    expect(
      comparison?.measures
        .filter(({ measure }) => measure.endsWith("limits"))
        .map(({ measure, lastWeek }) => [measure, lastWeek]),
    ).toEqual([
      ["Five-hour limits", 2],
      ["Weekly limits", 1],
      ["Other limits", 2],
    ]);
  });
});
