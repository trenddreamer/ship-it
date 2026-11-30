import { describe, expect, it } from "vitest";
import type { Comment, IssueEvent } from "../data.ts";
import {
  HOME,
  MARKETPLACE,
  SCHEDULE,
  fixture,
  flagged,
  measureAt as measureAll,
  repo,
} from "../test-data.ts";

// Measures with only this family's Flags: an empty repo raises the ready
// queue's Flag too, which no case here is about.
const SLOT_FLAGS = ["Over a slot's budget", "Started outside a slot", "Usage limit hit"];
const measureAt = (...args: Parameters<typeof measureAll>) => {
  const measurements = measureAll(...args);
  return { ...measurements, flags: SLOT_FLAGS.flatMap((flag) => flagged(measurements, flag)) };
};

// Every `agent:` label put on #71, #84, #86, #90, #112 and #113 on 28 and
// 29 Nov 2026 (but `agent:in-progress`), by the Owner's account or the
// Factory's bot, oldest first.
const EVENTS = fixture<IssueEvent[]>("slots/fixtures/label-events.json");
// Chief's `Started:` and `Retry:` comments on them.
const CHIEF = fixture<Comment[]>("slots/fixtures/chief-comments.json");

const ticket = (n: number): string => `https://github.com/${HOME}/issues/${n}`;
const comment = (n: number): string =>
  CHIEF.find(({ html_url }) => html_url.startsWith(`${ticket(n)}#`))!.html_url;

// Monday 30 Nov 2026, 05:30 SAST: the 24 hours are Sunday 29 Nov's.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";

const home = (events: IssueEvent[] = EVENTS, comments: Comment[] = CHIEF) =>
  repo(HOME, { events, comments });

describe("Tickets started, per slot", () => {
  it("counts Chief's starts in the slot they fall in", () => {
    // Sunday 29 Nov, 17:02 SAST: Chief started #112 and #113.
    const measurements = measureAt(MONDAY_MORNING, { home: home() });

    expect(measurements.total.day.slots.slots).toEqual([
      {
        slot: "Sun 29 Nov 17:00",
        start: "2026-11-29T15:00:00.000Z",
        budget: 2,
        tickets: 2,
        starts: [
          {
            ticket: ticket(112),
            label: "agent:explore",
            at: "2026-11-29T15:02:51Z",
            retry: false,
            comment: comment(112),
          },
          {
            ticket: ticket(113),
            label: "agent:explore",
            at: "2026-11-29T15:02:55Z",
            retry: false,
            comment: comment(113),
          },
        ],
      },
    ]);
    expect(measurements.total.day.slots.outside).toEqual([]);
    expect(measurements.total.day.slots.overBudget).toEqual([]);
    expect(measurements.flags).toEqual([]);
  });

  it("counts them in the Home repo's section, where the Tickets are", () => {
    const { repos } = measureAt(MONDAY_MORNING, { home: home() });

    expect(repos[0]?.day.slots.slots).toHaveLength(1);
    expect(repos[1]?.day.slots.slots).toEqual([]);
  });
});

const is90 = (event: IssueEvent): boolean => event.issue.number === 90;

// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are Saturday 28 Nov's.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";

describe("a slot's budget", () => {
  it("shows a third Ticket started in a 2-Ticket slot as over budget, and flags it", () => {
    // Saturday 28 Nov: Chief started #84 and #86 at 18:45 SAST, then #90 at
    // 19:31, and each again with agent:implement at 19:41, all in the 17:00
    // slot.
    const { total, flags } = measureAt(SUNDAY_MORNING, { home: home() });
    const slot = total.day.slots.slots[0];

    expect(slot?.slot).toBe("Sat 28 Nov 17:00");
    expect(slot?.tickets).toBe(3);
    expect(slot?.starts.map(({ ticket: url, label }) => [url, label])).toEqual([
      [ticket(84), "agent:explore"],
      [ticket(86), "agent:explore"],
      [ticket(90), "agent:explore"],
      [ticket(84), "agent:implement"],
      [ticket(86), "agent:implement"],
      [ticket(90), "agent:implement"],
    ]);
    expect(
      total.day.slots.overBudget
        .filter(({ slot: name }) => name === "Sat 28 Nov 17:00")
        .map(({ ticket: url, label }) => [url, label]),
    ).toEqual([
      [ticket(90), "agent:explore"],
      [ticket(90), "agent:implement"],
    ]);
    expect(flags).toContainEqual({
      flag: "Over a slot's budget",
      text: "The Sat 28 Nov 17:00 slot, with a budget of 2, started more: #90.",
      links: [
        "https://github.com/trenddreamer/ship-it/issues/90#issuecomment-7243082389",
        "https://github.com/trenddreamer/ship-it/issues/90#issuecomment-7243216973",
      ],
    });
  });

  it("counts Chief's retries in the slot they start in, and against its budget", () => {
    // Saturday 28 Nov, 23:22 and 23:28 SAST, after the five-hour limit reset.
    const { total } = measureAt(SUNDAY_MORNING, { home: home() });
    const slot = total.day.slots.slots[1];

    expect(slot?.slot).toBe("Sat 28 Nov 22:00");
    expect(slot?.starts.map(({ ticket: url, label, retry }) => [url, label, retry])).toEqual([
      [ticket(90), "agent:review", true],
      [ticket(86), "agent:review", true],
      [ticket(84), "agent:implement", true],
    ]);
    expect(total.day.slots.overBudget.at(-1)).toMatchObject({
      ticket: ticket(84),
      slot: "Sat 28 Nov 22:00",
    });
  });

  it("flags a slot one Ticket over its budget, naming each Ticket over once", () => {
    // Made up: the same Saturday, with a budget of 1 in every slot.
    const schedule = {
      ...SCHEDULE,
      slots: SCHEDULE.slots.map((slot) => ({ ...slot, budget: 1 })),
    };
    const { flags } = measureAt(SUNDAY_MORNING, { home: home() }, schedule);

    expect(flags.map(({ text }) => text)).toEqual([
      "The Sat 28 Nov 17:00 slot, with a budget of 1, started more: #86, #90.",
      "The Sat 28 Nov 22:00 slot, with a budget of 1, started more: #86, #84.",
    ]);
  });

  it("flags a slot with a single start over its budget", () => {
    const { flags } = measureAt(SUNDAY_MORNING, { home: home() });

    expect(flags).toContainEqual({
      flag: "Over a slot's budget",
      text: "The Sat 28 Nov 22:00 slot, with a budget of 2, started more: #84.",
      links: ["https://github.com/trenddreamer/ship-it/issues/84#issuecomment-7246049704"],
    });
  });

  it("counts a Ticket started twice in a slot once against its budget", () => {
    // Made up: #112 explored and then retried, then #113, all in the
    // Tuesday 1 Dec 17:00 slot.
    const first = startedAt(112, "2026-12-01T15:10:00Z");
    const again = startedAt(112, "2026-12-01T16:10:00Z");
    const other = startedAt(113, "2026-12-01T17:10:00Z");
    const { total, flags } = measureAt("2026-12-02T03:30:00Z", {
      home: home(
        [...first.events, ...again.events, ...other.events],
        [...first.comments, ...again.comments, ...other.comments],
      ),
    });

    expect(total.day.slots.slots[0]?.tickets).toBe(2);
    expect(total.day.slots.overBudget).toEqual([]);
    expect(flags).toEqual([]);
  });

  it("is a budget for every repo together", () => {
    // Made up: #90 is a Ticket in another repo, started in the same slots
    // as #84 and #86.
    const { repos, total } = measureAt(SUNDAY_MORNING, {
      home: home(
        EVENTS.filter((event) => !is90(event)),
        CHIEF.filter(({ html_url }) => !html_url.startsWith(`${ticket(90)}#`)),
      ),
      marketplace: repo(MARKETPLACE, {
        events: EVENTS.filter(is90),
        comments: CHIEF.filter(({ html_url }) => html_url.startsWith(`${ticket(90)}#`)).map(
          (note) => ({
            ...note,
            html_url: note.html_url.replace("/ship-it/", "/ship-it-marketplace/"),
          }),
        ),
      }),
    });

    expect(repos[1]?.day.slots.overBudget.map(({ label }) => label)).toEqual([
      "agent:explore",
      "agent:implement",
    ]);
    expect(repos[0]?.day.slots.overBudget.map(({ ticket: url }) => url)).toEqual([ticket(84)]);
    expect(total.day.slots.overBudget).toHaveLength(3);
  });
});

// One of Chief's real starts, made up as if it had happened at another time.
const startedAt = (n: number, at: string): { events: IssueEvent[]; comments: Comment[] } => {
  const event = EVENTS.find(
    (e) => e.issue.number === n && e.label?.name === "agent:explore" && e.actor?.type === "User",
  )!;
  const note = CHIEF.find(({ html_url }) => html_url === comment(n))!;
  const offset = Date.parse(note.created_at) - Date.parse(event.created_at);
  return {
    events: [{ ...event, created_at: at }],
    comments: [{ ...note, created_at: new Date(Date.parse(at) + offset).toISOString() }],
  };
};

describe("outside a slot", () => {
  it("shows a start at 15:00 on a weekday as outside a slot, and flags it", () => {
    // Made up: #112 started on Tuesday 1 Dec at 15:00 SAST.
    const { events, comments } = startedAt(112, "2026-12-01T13:00:00Z");
    const { total, flags } = measureAt("2026-12-02T03:30:00Z", { home: home(events, comments) });

    expect(total.day.slots.slots).toEqual([]);
    expect(total.day.slots.outside).toMatchObject([
      { ticket: ticket(112), at: "2026-12-01T13:00:00Z" },
    ]);
    expect(flags).toEqual([
      {
        flag: "Started outside a slot",
        text: "1 started outside a slot: #112 at Tue 1 Dec 15:00.",
        links: [comment(112)],
      },
    ]);
  });

  it("flags every start outside a slot in one Flag, and a spec's start too", () => {
    // Made up: #112 started at 15:00 SAST on Tuesday 1 Dec, and #113, as a
    // spec, at 15:30.
    const first = startedAt(112, "2026-12-01T13:00:00Z");
    const second = startedAt(113, "2026-12-01T13:30:00Z");
    const { flags } = measureAt("2026-12-02T03:30:00Z", {
      home: home(
        [
          ...first.events,
          ...second.events.map((e) => ({ ...e, label: { name: "agent:implement-spec" } })),
        ],
        [
          ...first.comments,
          ...second.comments.map((note) => ({
            ...note,
            body: note.body.replace("agent:explore", "agent:implement-spec"),
          })),
        ],
      ),
    });

    expect(flags).toEqual([
      {
        flag: "Started outside a slot",
        text: "2 started outside a slot: #112 at Tue 1 Dec 15:00, #113 at Tue 1 Dec 15:30.",
        links: [comment(112), comment(113)],
      },
    ]);
  });

  it("counts a start at 15:00 on a weekend in the 12:00 slot", () => {
    // Made up: #112 started on Saturday 5 Dec at 15:00 SAST.
    const { events, comments } = startedAt(112, "2026-12-05T13:00:00Z");
    const { total, flags } = measureAt("2026-12-06T03:30:00Z", { home: home(events, comments) });

    expect(total.day.slots.slots.map(({ slot, budget }) => [slot, budget])).toEqual([
      ["Sat 5 Dec 12:00", 2],
    ]);
    expect(flags).toEqual([]);
  });

  it.each([
    // Made up, each: #112 started at the time given.
    ["the moment a slot starts", "2026-12-01T15:00:00Z", "Tue 1 Dec 17:00"],
    ["in the last second of a slot's five hours", "2026-12-01T19:59:59Z", "Tue 1 Dec 17:00"],
    ["after midnight, in the night before's slot", "2026-12-05T23:30:00Z", "Sat 5 Dec 22:00"],
    ["in the weekday 03:00 slot", "2026-12-01T01:30:00Z", "Tue 1 Dec 03:00"],
    ["at 05:00 on a weekend, before its first slot", "2026-12-05T03:00:00Z", undefined],
    ["five hours after a slot starts", "2026-12-01T06:00:00Z", undefined],
    ["in the last second of the 03:00 slot", "2026-12-01T05:59:59Z", "Tue 1 Dec 03:00"],
    ["a minute before a slot", "2026-12-01T14:59:00Z", undefined],
  ])("places a start %s", (_, at, slot) => {
    const { events, comments } = startedAt(112, at);
    // Monday 7 Dec, 01:00 SAST: the week so far is 30 Nov to 6 Dec 05:00.
    const { total } = measureAt("2026-12-06T23:00:00Z", { home: home(events, comments) });

    expect(total.week.slots.slots.map((s) => s.slot)).toEqual(slot ? [slot] : []);
    expect(total.week.slots.outside).toHaveLength(slot ? 0 : 1);
  });

  it("takes a slot's length from the schedule file", () => {
    // Made up: #112 started on Tuesday 1 Dec at 21:00 SAST, with slots of
    // three hours.
    const { events, comments } = startedAt(112, "2026-12-01T19:00:00Z");
    const { total } = measureAt(
      "2026-12-02T03:30:00Z",
      { home: home(events, comments) },
      { ...SCHEDULE, slot_hours: 3 },
    );

    expect(total.day.slots.outside).toHaveLength(1);
  });
});

describe("starts that belong to no slot", () => {
  it("are the Owner's own when Chief didn't note them, and aren't flagged", () => {
    // Saturday 28 Nov, 14:59, 15:05 and 16:02 SAST: the Owner started #71
    // himself, before the Team began. The Factory's own agent:implement on
    // it, and his agent:review, start nothing.
    const { total } = measureAt(SUNDAY_MORNING, { home: home() });

    expect(
      total.day.slots.byOwner
        .filter(({ ticket: url }) => url === ticket(71))
        .map(({ label, at }) => [label, at]),
    ).toEqual([
      ["agent:explore", "2026-11-28T12:59:34Z"],
      ["agent:explore", "2026-11-28T13:05:40Z"],
      ["agent:explore", "2026-11-28T14:02:59Z"],
    ]);
    expect(total.day.slots.outside).toEqual([]);
  });

  it("leave out what Feedback starts", () => {
    // Made up: Feedback's App put agent:explore on a Ticket it filed.
    const { events } = startedAt(112, "2026-12-01T13:00:00Z");
    const feedback = events.map((event) => ({
      ...event,
      actor: { login: "trenddreamer-feedback[bot]", type: "Bot" },
    }));
    const { total, flags } = measureAt("2026-12-02T03:30:00Z", { home: home(feedback, []) });

    expect(total.day.slots).toEqual({
      slots: [],
      outside: [],
      overBudget: [],
      byOwner: [],
      limits: [],
    });
    expect(flags).toEqual([]);
  });

  it.each([
    [
      "on another Ticket",
      (note: Comment) => ({ ...note, html_url: note.html_url.replace("/112#", "/113#") }),
    ],
    [
      "for another label",
      (note: Comment) => ({ ...note, body: note.body.replace("explore", "implement") }),
    ],
    ["signed with more after it", (note: Comment) => ({ ...note, body: `${note.body} for Lead` })],
    [
      "quoting a signature",
      (note: Comment) => ({ ...note, body: note.body.replace("— Chief", "Lead wrote — Chief") }),
    ],
    [
      "signed by another role",
      (note: Comment) => ({ ...note, body: note.body.replace("Chief", "Lead") }),
    ],
    [
      "neither a start nor a retry",
      (note: Comment) => ({ ...note, body: note.body.replace("Started", "Held") }),
    ],
    [
      "quoting a start, not opening with one",
      (note: Comment) => ({ ...note, body: `Not yet. ${note.body}` }),
    ],
    ["eleven minutes after", (note: Comment) => ({ ...note, created_at: "2026-12-01T13:11:00Z" })],
    ["eleven minutes before", (note: Comment) => ({ ...note, created_at: "2026-12-01T12:49:00Z" })],
  ])("count as the Owner's when Chief's note is %s", (_, change) => {
    // Made up: #112 started on Tuesday 1 Dec at 15:00 SAST.
    const { events, comments } = startedAt(112, "2026-12-01T13:00:00Z");
    const { total } = measureAt("2026-12-02T03:30:00Z", {
      home: home(events, comments.map(change)),
    });

    expect(total.day.slots.byOwner).toEqual([
      { ticket: ticket(112), label: "agent:explore", at: "2026-12-01T13:00:00Z", retry: false },
    ]);
    expect(total.day.slots.outside).toEqual([]);
  });

  it.each([
    ["ten minutes after", "2026-12-01T13:10:00Z"],
    ["ten minutes before", "2026-12-01T12:50:00Z"],
  ])("take Chief's note %s as his", (_, created_at) => {
    const { events, comments } = startedAt(112, "2026-12-01T13:00:00Z");
    const noted = comments.map((note) => ({ ...note, created_at }));
    const { total } = measureAt("2026-12-02T03:30:00Z", { home: home(events, noted) });

    expect(total.day.slots.outside).toHaveLength(1);
  });

  it("leave out a review the Owner's account asked for with no Retry: from Chief", () => {
    // Saturday 28 Nov, 18:27 SAST: agent:review on #71, by the Owner.
    const { total } = measureAt(SUNDAY_MORNING, { home: home() });

    expect(total.day.slots.byOwner.map(({ label }) => label)).not.toContain("agent:review");
  });
});

describe("Monday's comparison", () => {
  it("sets last week's starts and limits against the week before's", () => {
    // Monday 30 Nov, 05:30 SAST: last week holds every recorded start.
    const { comparison } = measureAt(MONDAY_MORNING, { home: home() });

    expect(
      comparison?.measures
        .filter(({ family }) => family === "Slots and usage limits")
        .map(({ measure, weekBefore, lastWeek }) => [measure, weekBefore, lastWeek]),
    ).toEqual([
      ["Started by Chief in a slot", 0, 11],
      ["Retries in a slot", 0, 3],
      ["Started outside a slot", 0, 0],
      ["Started over a slot's budget", 0, 3],
      ["Started by the Owner, in no slot", 0, 5],
      ["Five-hour limits", 0, 0],
      ["Weekly limits", 0, 0],
      ["Other limits", 0, 0],
    ]);
  });
});
