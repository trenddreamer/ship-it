import { describe, expect, it } from "vitest";
import type { Issue, IssueEvent, Pull } from "../data.ts";
import { measure } from "../measure.ts";
import { HOME, MARKETPLACE, SCHEDULE, fixture, flagged, measureAt, repo } from "../test-data.ts";

// The label events on Scout's three Ideas, #87 to #89 (28 Nov 2026,
// 16:42Z), and on the Designer's Ticket #103 (29 Nov, 07:44Z).
const EVENTS = fixture<IssueEvent[]>("team-work/fixtures/home-events.json");

// The Home repo's open issues on 29 Nov 2026 at 16:45Z: nine Tickets at
// `ready-for-agent` (#103 a design Ticket), and the three Ideas.
const ISSUES = fixture<Issue[]>("team-work/fixtures/home-issues.json");

// The Marketplace's pull requests: the two `DESIGN.md` PRs (#4, #10), the
// `DIRECTION.md` PR (#3), and two the Factory built (#12 merged, #7 closed).
const PULLS = fixture<Pull[]>("team-work/fixtures/marketplace-pulls.json");
const pull = (number: number): Pull => PULLS.find((pr) => pr.number === number)!;

// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are Saturday 28 Nov's, and
// the week so far runs from Monday 23 Nov.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";
// Monday 30 Nov 2026, 05:30 SAST: the 24 hours are Sunday 29 Nov's, and the
// week so far began at midnight.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";

const issue = (number: number): string => `https://github.com/${HOME}/issues/${number}`;

const ideaLabel = (number: number): IssueEvent =>
  EVENTS.find((event) => event.issue.number === number && event.label?.name === "idea")!;

// Made up, as no Idea has been taken or declined yet: an event on an Idea,
// in the shape of Scout's real label event on it.
const madeUp = (number: number, change: Partial<IssueEvent>): IssueEvent => ({
  ...ideaLabel(number),
  ...change,
});
const unlabelled = (number: number, label: string, created_at: string): IssueEvent =>
  madeUp(number, { event: "unlabeled", label: { name: label }, created_at });
const labelled = (number: number, label: string, created_at: string): IssueEvent =>
  madeUp(number, { event: "labeled", label: { name: label }, created_at });
const closed = (number: number, state_reason: string, created_at: string): IssueEvent =>
  madeUp(number, { event: "closed", label: null, state_reason, created_at });

const homeAt = (now: string, events: IssueEvent[], issues: Issue[] = []) =>
  measureAt(now, { home: repo(HOME, { events, issues }) }).repos[0]!;

describe("Ideas", () => {
  it("counts each Idea filed once, when Scout labels it", () => {
    const home = homeAt(SUNDAY_MORNING, [...EVENTS, labelled(87, "idea", "2026-11-28T20:00:00Z")]);

    expect(home.day.teamWork.ideas.filed).toEqual([issue(87), issue(88), issue(89)]);
  });

  it("reads the events in time order, as GitHub lists them newest first", () => {
    const home = homeAt(SUNDAY_MORNING, [
      labelled(87, "idea", "2026-11-29T04:00:00Z"),
      ...EVENTS.toReversed(),
    ]);

    expect(home.day.teamWork.ideas.filed).toEqual([issue(87), issue(88), issue(89)]);
  });

  it("counts an Idea in the period Scout filed it", () => {
    expect(homeAt(MONDAY_MORNING, EVENTS).day.teamWork.ideas.filed).toEqual([]);
  });

  it("counts an Idea turned into a Ticket once, when Lead has swapped `idea` for `ready-for-agent`", () => {
    // Made up: Lead takes #87 on Saturday evening, and Chief later starts it,
    // taking `ready-for-agent` off and on.
    const events = [
      ...EVENTS,
      labelled(87, "ready-for-agent", "2026-11-28T18:00:00Z"),
      unlabelled(87, "idea", "2026-11-28T18:00:02Z"),
      unlabelled(87, "ready-for-agent", "2026-11-28T19:00:00Z"),
      labelled(87, "ready-for-agent", "2026-11-28T20:00:00Z"),
    ];

    const { day } = homeAt(SUNDAY_MORNING, events);

    expect(day.teamWork.ideas).toEqual({
      filed: [issue(87), issue(88), issue(89)],
      taken: [issue(87)],
      declined: [],
    });
  });

  it("counts an Idea taken when the second of the two label changes is made", () => {
    // Made up: `idea` comes off before Sunday's 05:00, `ready-for-agent` on after.
    const events = [
      ...EVENTS,
      unlabelled(87, "idea", "2026-11-29T02:59:00Z"),
      labelled(87, "ready-for-agent", "2026-11-29T03:01:00Z"),
    ];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.taken).toEqual([]);
    expect(homeAt(MONDAY_MORNING, events).day.teamWork.ideas.taken).toEqual([issue(87)]);
  });

  it("counts an Idea taken when `idea` comes off after `ready-for-agent` goes on", () => {
    // Made up: `ready-for-agent` on before Sunday's 05:00, `idea` off after.
    const events = [
      ...EVENTS,
      labelled(87, "ready-for-agent", "2026-11-29T02:59:00Z"),
      unlabelled(87, "idea", "2026-11-29T03:01:00Z"),
    ];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.taken).toEqual([]);
    expect(homeAt(MONDAY_MORNING, events).day.teamWork.ideas.taken).toEqual([issue(87)]);
  });

  it("doesn't count an Idea taken until it has both label changes", () => {
    const events = [...EVENTS, unlabelled(87, "idea", "2026-11-28T18:00:00Z")];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.taken).toEqual([]);
    expect(
      homeAt(SUNDAY_MORNING, [...EVENTS, labelled(87, "ready-for-agent", "2026-11-28T18:00:00Z")])
        .day.teamWork.ideas.taken,
    ).toEqual([]);
  });

  it("counts an Idea declined once, when Lead closes it as not planned", () => {
    // Made up: Lead declines #88 on Saturday evening, with `idea` still on.
    const events = [...EVENTS, closed(88, "not_planned", "2026-11-28T18:10:00Z")];

    const { day } = homeAt(SUNDAY_MORNING, events);

    expect(day.teamWork.ideas.declined).toEqual([issue(88)]);
    expect(day.teamWork.ideas.taken).toEqual([]);
  });

  it("counts a decline in the period it was closed", () => {
    const events = [...EVENTS, closed(88, "not_planned", "2026-11-29T03:10:00Z")];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([]);
    expect(homeAt(MONDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([issue(88)]);
  });

  it("doesn't count an issue declined unless it was an Idea when closed", () => {
    // Real: #61 was closed as not planned, and was never an Idea.
    const events = [
      ...EVENTS,
      madeUp(61, {
        event: "closed",
        label: null,
        state_reason: "not_planned",
        created_at: "2026-11-28T18:00:00Z",
        issue: { number: 61, html_url: issue(61) },
      }),
      // Made up: `idea` came off #88 before it was closed.
      unlabelled(88, "idea", "2026-11-28T18:05:00Z"),
      closed(88, "not_planned", "2026-11-28T18:10:00Z"),
      // Made up: #89 closed as done, not declined.
      closed(89, "completed", "2026-11-28T18:10:00Z"),
      // Made up: #87's `idea` came off as it was closed.
      unlabelled(87, "idea", "2026-11-28T18:20:00Z"),
      closed(87, "not_planned", "2026-11-28T18:20:00Z"),
    ];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([]);
  });

  it("counts an Idea declined that was labelled before the data begins, by its labels now", () => {
    // Made up: #89 closed as not planned, with no label event of its own in
    // the data, and `idea` on it still.
    const before = ISSUES.find(({ number }) => number === 89)!;
    const events = [closed(89, "not_planned", "2026-11-28T18:10:00Z")];

    const withIssue = [{ ...before, state: "closed" }];
    // Made up: #61, closed the same way, with no `idea` on it now.
    const notAnIdea = {
      ...closed(89, "not_planned", "2026-11-28T18:10:00Z"),
      issue: { number: 61, html_url: issue(61) },
    };

    expect(homeAt(SUNDAY_MORNING, events, withIssue).day.teamWork.ideas.declined).toEqual([
      issue(89),
    ]);
    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([]);
    expect(homeAt(SUNDAY_MORNING, [notAnIdea], withIssue).day.teamWork.ideas.declined).toEqual([]);
  });

  it("counts an Idea declined with another label taken off before it was closed", () => {
    const events = [
      ...EVENTS,
      unlabelled(88, "repo:marketplace", "2026-11-28T18:00:00Z"),
      closed(88, "not_planned", "2026-11-28T18:10:00Z"),
    ];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([issue(88)]);
  });

  it("counts an Idea declined once, however often it is closed", () => {
    const events = [
      ...EVENTS,
      closed(88, "not_planned", "2026-11-28T18:10:00Z"),
      madeUp(88, { event: "reopened", label: null, created_at: "2026-11-28T18:20:00Z" }),
      closed(88, "not_planned", "2026-11-28T18:30:00Z"),
    ];

    expect(homeAt(SUNDAY_MORNING, events).day.teamWork.ideas.declined).toEqual([issue(88)]);
  });
});

describe("Design Tickets", () => {
  it("counts a design Ticket filed when the Designer labels it `design`", () => {
    // Real: #103, 29 Nov 07:44:58Z.
    const home = homeAt(MONDAY_MORNING, EVENTS);

    expect(home.day.teamWork.design.filed).toEqual([issue(103)]);
    expect(home.week.teamWork.design.filed).toEqual([]);
  });

  it("counts a design Ticket merged when a Factory PR that closed it merges, in the PR's repo", () => {
    // Made up: no design Ticket has been built yet. A PR for #103 in the
    // shape of PR #12, merged on Sunday, and an earlier one for it closed.
    const merged = {
      ...pull(12),
      html_url: `https://github.com/${MARKETPLACE}/pull/20`,
      head: { ref: "agent/issue-103-46300000000" },
      merged_at: "2026-11-29T18:00:00Z",
    };
    const closedUnmerged = { ...pull(7), head: { ref: "agent/issue-103-46290000000" } };
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { issues: ISSUES }),
      marketplace: repo(MARKETPLACE, { pulls: [merged, closedUnmerged, pull(12)] }),
    });

    expect(measurements.repos[1]?.day.teamWork.design.merged).toEqual([merged.html_url]);
    expect(measurements.repos[0]?.day.teamWork.design.merged).toEqual([]);
    expect(measurements.total.day.teamWork.design.merged).toEqual([merged.html_url]);
  });

  it("counts a design Ticket merged in the period its PR merged", () => {
    const merged = { ...pull(12), head: { ref: "agent/issue-103-46300000000" } };
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { issues: ISSUES }),
      marketplace: repo(MARKETPLACE, { pulls: [merged] }),
    });

    expect(measurements.total.day.teamWork.design.merged).toEqual([]);
  });
});

describe("DESIGN.md PRs", () => {
  it("counts a PR that changes DESIGN.md, with no Ticket, opened and merged", () => {
    // Real: PR #4, opened 28 Nov 16:43Z and merged 17:01Z. PR #3 changed
    // DIRECTION.md, and PR #10 came on Sunday.
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: PULLS }),
    });

    expect(measurements.repos[1]?.day.teamWork.designPrs).toEqual({
      opened: [pull(4).html_url],
      merged: [pull(4).html_url],
    });
  });

  it("counts opened and merged each in its own period", () => {
    // Made up: PR #10 opened on Saturday, merged on Sunday.
    const late = { ...pull(10), created_at: "2026-11-28T20:00:00Z" };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: [late, pull(4)] }),
    });

    expect(measurements.total.day.teamWork.designPrs).toEqual({
      opened: [],
      merged: [late.html_url],
    });
  });

  it("doesn't count a merged Factory PR for a Ticket that isn't a design Ticket", () => {
    // Made up: #112, not a design Ticket, merged on Sunday.
    const merged = { ...pull(12), head: { ref: "agent/issue-112-46300000000" } };
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { issues: ISSUES }),
      marketplace: repo(MARKETPLACE, { pulls: [merged] }),
    });

    expect(measurements.total.day.teamWork.design.merged).toEqual([]);
  });

  it("finds the design Tickets in the Home repo only, wherever the data lists it", () => {
    // Made up: the Marketplace has an issue #103 labelled `design`, and the
    // Home repo's #103 isn't one. The Home repo comes second in the data.
    const merged = { ...pull(12), head: { ref: "agent/issue-103-46300000000" } };
    const design = ISSUES.find(({ number }) => number === 103)!;
    const measurements = measure({
      data: {
        home: HOME,
        repos: [
          repo(MARKETPLACE, { issues: [design], pulls: [merged] }),
          repo(HOME, { issues: [{ ...design, labels: [] }] }),
        ],
      },
      schedule: SCHEDULE,
      now: new Date(MONDAY_MORNING),
    });

    expect(measurements.total.day.teamWork.design.merged).toEqual([]);
  });

  it("doesn't count a PR whose files weren't read", () => {
    const { files: _, ...unread } = pull(4);
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: [unread] }),
    });

    expect(measurements.total.day.teamWork.designPrs.opened).toEqual([]);
  });

  it("doesn't count a Factory PR that changes DESIGN.md, which has its Ticket", () => {
    const factory = { ...pull(12), files: ["DESIGN.md"], created_at: "2026-11-28T20:00:00Z" };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: [factory] }),
    });

    expect(measurements.total.day.teamWork.designPrs.opened).toEqual([]);
  });
});

const flagsWith = (issues: Issue[]) =>
  flagged(measureAt(SUNDAY_MORNING, { home: repo(HOME, { issues }) }), "Ready queue");

describe("The ready queue", () => {
  const ready = ISSUES.filter(({ labels }) =>
    labels.some(({ name }) => name === "ready-for-agent"),
  );
  const queueOf = (size: number): Issue[] =>
    Array.from({ length: size }, (_, index) => ({
      ...ready[0]!,
      number: 200 + index,
      html_url: issue(200 + index),
    }));

  it("is the Tickets waiting at `ready-for-agent` now, in every period", () => {
    // Real: nine on 29 Nov, #83 to #112.
    const home = homeAt(SUNDAY_MORNING, [], ISSUES);

    expect(home.day.teamWork.readyQueue).toEqual(
      [112, 106, 103, 102, 101, 100, 97, 85, 83].map(issue),
    );
    expect(home.week.teamWork.readyQueue).toEqual(home.day.teamWork.readyQueue);
  });

  it("leaves out a closed issue still labelled `ready-for-agent`", () => {
    const home = homeAt(SUNDAY_MORNING, [], [{ ...ready[0]!, state: "closed" }]);

    expect(home.day.teamWork.readyQueue).toEqual([]);
  });

  it("is flagged under 3", () => {
    expect(flagsWith(queueOf(2))).toEqual([
      {
        flag: "Ready queue",
        text: "2 Tickets wait at `ready-for-agent`, under 3: the Factory is running dry.",
        links: [issue(200), issue(201)],
      },
    ]);
    expect(flagsWith(queueOf(3))).toEqual([]);
  });

  it("is flagged over 10", () => {
    expect(flagsWith(queueOf(11))).toEqual([
      {
        flag: "Ready queue",
        text: "11 Tickets wait at `ready-for-agent`, over 10: more than two days' work.",
        links: queueOf(11).map(({ html_url }) => html_url),
      },
    ]);
    expect(flagsWith(queueOf(10))).toEqual([]);
  });
});

describe("Monday's comparison", () => {
  it("sets each count of the Team's work over last week against the week before", () => {
    // Real: last week's three Ideas, #103, and PR #10. Made up: #87 taken
    // and #88 declined on Saturday, #103 merged, and PR #4 as if from the
    // week before.
    const events = [
      ...EVENTS,
      labelled(87, "ready-for-agent", "2026-11-28T18:00:00Z"),
      unlabelled(87, "idea", "2026-11-28T18:00:02Z"),
      closed(88, "not_planned", "2026-11-28T18:10:00Z"),
    ];
    const merged = { ...pull(12), head: { ref: "agent/issue-103-46300000000" } };
    const earlier = {
      ...pull(4),
      created_at: "2026-11-18T10:00:00Z",
      merged_at: "2026-11-18T11:00:00Z",
    };
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { events, issues: ISSUES }),
      marketplace: repo(MARKETPLACE, { pulls: [pull(10), earlier, merged] }),
    });

    expect(
      measurements.comparison?.measures
        .filter(({ family }) => family === "The Team's work")
        .map(({ measure: name, weekBefore, lastWeek }) => [name, weekBefore, lastWeek]),
    ).toEqual([
      ["Ideas filed", 0, 3],
      ["Ideas turned into Tickets", 0, 1],
      ["Ideas declined", 0, 1],
      ["Design Tickets filed", 0, 1],
      ["Design Tickets merged", 0, 1],
      ["DESIGN.md PRs opened", 1, 1],
      ["DESIGN.md PRs merged", 1, 1],
    ]);
  });
});
