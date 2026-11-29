import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Comment, Run } from "./data.ts";
import { FAMILIES } from "./families.ts";
import type { Family } from "./family.ts";
import { within } from "./periods.ts";
import { HOME, MARKETPLACE, fixture, measureAt, repo } from "./test-data.ts";

// A real run with its jobs, recorded from GitHub.
const recorded = (name: string): Run => fixture<Run>(`factory-runs/fixtures/${name}.json`);

// Made up: the same real run, as if it had started in the week before
// (16 to 22 Nov 2026), from which there is no recorded data.
const weekBefore = (name: string, created_at: string): Run => ({ ...recorded(name), created_at });

// Monday 30 Nov 2026, 05:30 SAST: last week is Monday 23 Nov to Sunday 29
// Nov, and the week before is 16 Nov to 22 Nov.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";

describe("Monday's comparison", () => {
  it("sets last week, Monday to Sunday in SAST, against the week before", () => {
    const { periods } = measureAt(MONDAY_MORNING, {});

    expect(periods.lastWeek).toEqual({
      start: "2026-11-22T22:00:00.000Z",
      end: "2026-11-29T22:00:00.000Z",
    });
    expect(periods.weekBefore).toEqual({
      start: "2026-11-15T22:00:00.000Z",
      end: "2026-11-22T22:00:00.000Z",
    });
  });

  it("counts every measure over both weeks, for every repo together", () => {
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, {
        // Last week: an explore run of 2.1 minutes on Friday 27 Nov.
        runs: [recorded("ship-it-45993173416")],
      }),
      marketplace: repo(MARKETPLACE, {
        runs: [
          // Last week: a review of 3.8 minutes on Sunday 29 Nov, and an
          // explore run that failed before any step on Saturday 28 Nov,
          // after 4 seconds of jobs (2.1 + 0.07 is 2.2 explore minutes).
          recorded("ship-it-marketplace-46277152949"),
          recorded("ship-it-marketplace-46140287188"),
          // The week before: two of the same review (Monday 16 Nov 00:00
          // SAST, its first moment, and Sunday 22 Nov 23:59 SAST, its last).
          weekBefore("ship-it-marketplace-46277152949", "2026-11-15T22:00:00Z"),
          weekBefore("ship-it-marketplace-46277152949", "2026-11-22T21:59:59Z"),
          // Neither week: Monday 30 Nov 00:00 SAST, and Sunday 15 Nov.
          weekBefore("ship-it-marketplace-46277152949", "2026-11-29T22:00:00Z"),
          weekBefore("ship-it-marketplace-46277152949", "2026-11-15T21:59:59Z"),
        ],
      }),
    });

    expect(
      measurements.comparison?.measures.filter(({ family }) => family === "Factory runs"),
    ).toEqual([
      { family: "Factory runs", measure: "Explore runs", weekBefore: 0, lastWeek: 2 },
      { family: "Factory runs", measure: "Explore runs failed", weekBefore: 0, lastWeek: 1 },
      { family: "Factory runs", measure: "Explore minutes", weekBefore: 0, lastWeek: 2.2 },
      { family: "Factory runs", measure: "Implement runs", weekBefore: 0, lastWeek: 0 },
      { family: "Factory runs", measure: "Implement runs failed", weekBefore: 0, lastWeek: 0 },
      { family: "Factory runs", measure: "Implement minutes", weekBefore: 0, lastWeek: 0 },
      { family: "Factory runs", measure: "Review runs", weekBefore: 2, lastWeek: 1 },
      { family: "Factory runs", measure: "Review runs failed", weekBefore: 0, lastWeek: 0 },
      { family: "Factory runs", measure: "Review minutes", weekBefore: 7.6, lastWeek: 3.8 },
      {
        family: "Factory runs",
        measure: "Every workflow's minutes",
        weekBefore: 7.6,
        lastWeek: 6,
      },
    ]);
  });

  it("is absent on any other day", () => {
    // Sunday 29 Nov 2026, 05:30 SAST.
    const sunday = measureAt("2026-11-29T03:30:00Z", {});
    // Monday 30 Nov 2026, 04:59 SAST: its 24 hours are still Sunday's.
    const beforeMonday = measureAt("2026-11-30T02:59:00Z", {});
    // Tuesday 1 Dec 2026, 05:30 SAST.
    const tuesday = measureAt("2026-12-01T03:30:00Z", {});

    for (const measurements of [sunday, beforeMonday, tuesday]) {
      expect(measurements.comparison).toBeUndefined();
      expect(measurements.periods.lastWeek).toBeUndefined();
      expect(measurements.periods.weekBefore).toBeUndefined();
    }
  });
});

// A family no ticket has added: comments, by who wrote them. It is added to
// FAMILIES as a new family is, by one more entry, and nothing else changes.
const comments: Family<Record<string, number>> = {
  title: "Comments",
  count: ({ context, repos, period }) => {
    const byAuthor: Record<string, number> = {};
    for (const { repo: name, comments: repoComments } of context.data.repos) {
      if (!repos.includes(name)) continue;
      for (const { user, created_at } of repoComments) {
        if (!user || !within(period, created_at)) continue;
        byAuthor[user.login] = (byAuthor[user.login] ?? 0) + 1;
      }
    }
    return byAuthor;
  },
  render: () => [],
  numbers: (byAuthor) =>
    Object.fromEntries(Object.entries(byAuthor).map(([login, n]) => [`Comments by ${login}`, n])),
};

// The Factory's real status comments on Saturday 28 Nov 2026, last week.
const STATUS_COMMENTS = fixture<Comment[]>("factory-runs/fixtures/status-comments.json");

describe("Monday's comparison, with a family added later", () => {
  const families = FAMILIES as Record<string, Family<unknown>>;
  beforeEach(() => {
    families["comments"] = comments as Family<unknown>;
  });
  afterEach(() => {
    delete families["comments"];
  });

  it("has the new family's measures after the others, with none for a week that had none", () => {
    // Made up: one of them as if the Owner had written it on Wednesday 18 Nov.
    const owners: Comment = {
      ...STATUS_COMMENTS[0]!,
      user: { login: "trenddreamer", type: "User" },
      created_at: "2026-11-18T10:00:00Z",
    };
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, { comments: [...STATUS_COMMENTS, owners] }),
    });

    expect(measurements.comparison?.measures.slice(-2)).toEqual([
      {
        family: "Comments",
        measure: "Comments by trenddreamer-factory[bot]",
        weekBefore: 0,
        lastWeek: 6,
      },
      { family: "Comments", measure: "Comments by trenddreamer", weekBefore: 1, lastWeek: 0 },
    ]);
    expect(measurements.comparison?.measures[0]?.family).toBe("Factory runs");
  });
});
