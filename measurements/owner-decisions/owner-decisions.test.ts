import { describe, expect, it } from "vitest";
import type { Comment, IssueEvent } from "../data.ts";
import { HOME, MARKETPLACE, fixture, flagged, measureAt, repo } from "../test-data.ts";

// Real comments on Home Tickets, 28–29 Nov 2026: Inspector's two **Owner:**
// questions (#71 at 18:48:07Z, #90 at 04:44:37Z), Lead's **Decisions** on
// #84 and #90 (before the question), Lead's reply on #90 that isn't headed
// **Decisions**, a comment signed `— Claude Code`, and an unsigned one of
// the Owner's.
const COMMENTS = fixture<Comment[]>("owner-decisions/fixtures/home-comments.json");
// Every `needs-a-human` label event on those Tickets: on #71 it came off at
// 18:52:47Z, on #90 at 04:46:42Z.
const EVENTS = fixture<IssueEvent[]>("owner-decisions/fixtures/home-events.json");
// The Factory's status comments, posted by its App.
const STATUS_COMMENTS = fixture<Comment[]>("factory-runs/fixtures/status-comments.json");

// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are Saturday 28 Nov's.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";
// Monday 30 Nov 2026, 05:30 SAST: the 24 hours are Sunday 29 Nov's.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";
// Tuesday 1 Dec 2026, 05:30 SAST: the 24 hours are Monday 30 Nov's.
const TUESDAY_MORNING = "2026-12-01T03:30:00Z";

const issue = (number: number): string => `https://github.com/${HOME}/issues/${number}`;
const comment = (id: number): Comment =>
  COMMENTS.find(({ html_url }) => html_url.endsWith(`-${id}`))!;
const INSPECTOR_ON_71 = comment(7244064653);
const INSPECTOR_ON_90 = comment(7250835221);
const LEAD_DECISIONS_ON_90 = comment(7243212600);
const CLAUDE_CODE = comment(7239609460);
const OWNER_UNSIGNED = comment(7238866125);

// The events on #90 without its real answer, `needs-a-human` coming off.
const UNANSWERED_90 = EVENTS.filter(
  (event) => !(event.issue.number === 90 && event.event === "unlabeled"),
);
const answer90 = EVENTS.find((event) => event.issue.number === 90 && event.event === "unlabeled")!;

// A comment moved onto #90 at a time, as if posted there then.
const on90 = (from: Comment, created_at: string): Comment => ({
  ...from,
  created_at,
  html_url: `${issue(90)}#issuecomment-1`,
});

const homeAt = (now: string, comments: Comment[], events: IssueEvent[] = EVENTS) =>
  measureAt(now, { home: repo(HOME, { comments, events }) });

// A comment with another body, posted on #90 on Sunday at 06:00Z.
const withBody = (from: Comment, body: string): Comment =>
  on90({ ...from, body }, "2026-11-29T06:00:00Z");

// When #90's question was answered, with an unsigned comment of the Owner's
// posted on Sunday at 06:00Z.
const answeredBy = (body: string): string | undefined =>
  homeAt(MONDAY_MORNING, [...COMMENTS, withBody(OWNER_UNSIGNED, body)], UNANSWERED_90).total.day
    .ownerDecisions.answered[0]?.answered;

describe("Tickets sent to the Owner", () => {
  it("counts each Ticket an **Owner:** question was asked on, in the period it was asked", () => {
    const saturday = homeAt(SUNDAY_MORNING, COMMENTS).repos[0]!;
    const sunday = homeAt(MONDAY_MORNING, COMMENTS).repos[0]!;

    expect(saturday.day.ownerDecisions.sent).toEqual([issue(71)]);
    expect(saturday.week.ownerDecisions.sent).toEqual([issue(71)]);
    expect(sunday.day.ownerDecisions.sent).toEqual([issue(90)]);
  });

  it("counts a Ticket asked twice once", () => {
    const again = on90(INSPECTOR_ON_90, "2026-11-29T04:45:00Z");

    expect(homeAt(MONDAY_MORNING, [...COMMENTS, again]).repos[0]!.day.ownerDecisions.sent).toEqual([
      issue(90),
    ]);
  });
});

describe("How long the Owner's decisions waited", () => {
  it("runs until `needs-a-human` comes off, when he answered in chat", () => {
    // Real: #71 waited 4 min 40 s, #90 2 min 5 s; Lead's reply on #90 at
    // 04:46:12Z isn't headed **Decisions**, so it doesn't end the wait.
    const measurements = homeAt(MONDAY_MORNING, COMMENTS);

    expect(homeAt(SUNDAY_MORNING, COMMENTS).total.day.ownerDecisions.answered).toEqual([
      {
        question: INSPECTOR_ON_71.html_url,
        asked: "2026-11-28T18:48:07Z",
        answered: "2026-11-28T18:52:47Z",
        hours: 0.1,
      },
    ]);
    expect(measurements.total.day.ownerDecisions.answered).toEqual([
      {
        question: INSPECTOR_ON_90.html_url,
        asked: "2026-11-29T04:44:37Z",
        answered: "2026-11-29T04:46:42Z",
        hours: 0,
      },
    ]);
  });

  it("shows a 30-hour wait for a question answered by removing `needs-a-human` 30 hours on", () => {
    // Made up: #90's label comes off on Monday 30 Nov at 10:44:37Z.
    const events = [...UNANSWERED_90, { ...answer90, created_at: "2026-11-30T10:44:37Z" }];

    const measurements = homeAt(TUESDAY_MORNING, COMMENTS, events);

    expect(measurements.total.day.ownerDecisions.answered).toEqual([
      {
        question: INSPECTOR_ON_90.html_url,
        asked: "2026-11-29T04:44:37Z",
        answered: "2026-11-30T10:44:37Z",
        hours: 30,
      },
    ]);
    expect(homeAt(MONDAY_MORNING, COMMENTS, events).total.day.ownerDecisions.answered).toEqual([]);
  });

  it("ends at the Owner's own unsigned comment", () => {
    const answer = on90(OWNER_UNSIGNED, "2026-11-29T06:00:00Z");

    const measurements = homeAt(MONDAY_MORNING, [...COMMENTS, answer], UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered[0]?.answered).toBe(
      "2026-11-29T06:00:00Z",
    );
  });

  it("ends at a role's **Decisions**", () => {
    const answer = on90(LEAD_DECISIONS_ON_90, "2026-11-29T07:00:00Z");

    const measurements = homeAt(MONDAY_MORNING, [...COMMENTS, answer], UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered[0]?.answered).toBe(
      "2026-11-29T07:00:00Z",
    );
  });

  it("ends at the first answer", () => {
    const comments = [
      ...COMMENTS,
      on90(LEAD_DECISIONS_ON_90, "2026-11-29T07:00:00Z"),
      on90(OWNER_UNSIGNED, "2026-11-29T06:00:00Z"),
    ];

    const measurements = homeAt(MONDAY_MORNING, comments, [
      ...UNANSWERED_90,
      { ...answer90, created_at: "2026-11-29T08:00:00Z" },
    ]);

    expect(measurements.total.day.ownerDecisions.answered[0]?.answered).toBe(
      "2026-11-29T06:00:00Z",
    );
  });

  it("doesn't end at a comment signed `— Claude Code`, the Factory's, or one on another Ticket", () => {
    const comments = [
      ...COMMENTS,
      on90(CLAUDE_CODE, "2026-11-29T06:00:00Z"),
      { ...STATUS_COMMENTS[3]!, created_at: "2026-11-29T06:00:00Z" },
      { ...OWNER_UNSIGNED, created_at: "2026-11-29T06:00:00Z" },
    ];

    const measurements = homeAt(MONDAY_MORNING, comments, UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered).toEqual([]);
    expect(measurements.total.day.ownerDecisions.waiting).toEqual([
      { question: INSPECTOR_ON_90.html_url, asked: "2026-11-29T04:44:37Z", hours: 22.8 },
    ]);
  });

  it("doesn't end at an answer before the question, or `needs-a-human` coming off another Ticket", () => {
    // Real: Lead's **Decisions** on #90 came the day before; and #84's and
    // #112's labels come off.
    const measurements = homeAt(MONDAY_MORNING, COMMENTS, UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered).toEqual([]);
  });

  it("doesn't end at **Decisions** signed `— Claude Code`, or a role's comment headed otherwise", () => {
    // Made up: the Claude Code session's comment headed **Decisions**; and
    // Lead's **Decisions** on #90 headed otherwise, ending in a line break.
    const comments = [
      ...COMMENTS,
      withBody(CLAUDE_CODE, `**Decisions**\n\n${CLAUDE_CODE.body}`),
      withBody(LEAD_DECISIONS_ON_90, `Answers:\n\n${LEAD_DECISIONS_ON_90.body}`),
      withBody(LEAD_DECISIONS_ON_90, `Answers, not **Decisions**\n${LEAD_DECISIONS_ON_90.body}`),
    ];

    const measurements = homeAt(MONDAY_MORNING, comments, UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered).toEqual([]);
  });

  it("ends at **Decisions** after a blank line", () => {
    const answer = on90(
      { ...LEAD_DECISIONS_ON_90, body: `\n${LEAD_DECISIONS_ON_90.body}` },
      "2026-11-29T07:00:00Z",
    );

    const measurements = homeAt(MONDAY_MORNING, [...COMMENTS, answer], UNANSWERED_90);

    expect(measurements.total.day.ownerDecisions.answered[0]?.answered).toBe(
      "2026-11-29T07:00:00Z",
    );
  });

  it("takes the Owner's comment that quotes a signature, not as a line of its own, as his", () => {
    // Made up: two unsigned comments of the Owner's that name Lead.
    expect(answeredBy("Agreed — Lead (Marketplace Team)")).toBe("2026-11-29T06:00:00Z");
    expect(answeredBy("— Lead (Marketplace Team) has it right.")).toBe("2026-11-29T06:00:00Z");
  });

  it("counts a question on a `DESIGN.md` PR in the repo of the PR", () => {
    // Made up: Inspector's #71 question asked on the Marketplace's PR #4.
    const pr = `https://github.com/${MARKETPLACE}/pull/4`;
    const question = { ...INSPECTOR_ON_71, html_url: `${pr}#issuecomment-1` };
    const removed = { ...EVENTS[0]!, issue: { number: 4, html_url: pr } };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        comments: [question],
        events: [{ ...removed, event: "unlabeled", created_at: "2026-11-28T19:48:07Z" }],
      }),
    });

    expect(measurements.repos[1]?.day.ownerDecisions.sent).toEqual([pr]);
    expect(measurements.repos[1]?.day.ownerDecisions.answered[0]?.hours).toBe(1);
    expect(measurements.repos[0]?.day.ownerDecisions.sent).toEqual([]);
  });
});

const waiting = (now: string, events = UNANSWERED_90) =>
  flagged(homeAt(now, COMMENTS, events), "Owner question waiting");

describe("An **Owner:** question waiting", () => {
  it("is flagged once it has waited more than 24 hours", () => {
    expect(waiting("2026-11-30T05:00:00Z")).toEqual([
      {
        flag: "Owner question waiting",
        text: "An **Owner:** question has waited 24.3 hours.",
        links: [INSPECTOR_ON_90.html_url],
      },
    ]);
  });

  it("isn't flagged at 24 hours", () => {
    expect(waiting("2026-11-30T04:44:37Z")).toEqual([]);
  });

  it("isn't flagged once answered", () => {
    expect(waiting("2026-12-01T05:00:00Z", EVENTS)).toEqual([]);
  });

  it("is flagged every day it waits, however long before the week it was asked", () => {
    // #90's question of Sunday 29 Nov, unanswered on Wednesday 9 Dec, more
    // than a week on.
    expect(waiting("2026-12-09T03:30:00Z")).toEqual([
      expect.objectContaining({
        text: "An **Owner:** question has waited 238.8 hours.",
        links: [INSPECTOR_ON_90.html_url],
      }),
    ]);
  });
});

describe("Monday's comparison", () => {
  it("sets the Owner's decisions over last week against the week before", () => {
    // Real: last week's two questions, which waited 4 min 40 s and 2 min 5 s.
    const measurements = homeAt(MONDAY_MORNING, COMMENTS);

    expect(
      measurements.comparison?.measures
        .filter(({ family }) => family === "The Owner's decisions")
        .map(({ measure, weekBefore, lastWeek }) => [measure, weekBefore, lastWeek]),
    ).toEqual([
      ["Tickets sent to the Owner", 0, 2],
      ["Decisions made", 0, 2],
      ["Longest wait for a decision, in hours", 0, 0.1],
    ]);
  });
});
