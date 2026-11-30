import { describe, expect, it } from "vitest";
import { HOME, MARKETPLACE, SCHEDULE, measureAt } from "./test-data.ts";

describe("the periods", () => {
  it("are the 24 hours to 05:00 SAST, and the week so far from Monday 00:00 SAST", () => {
    // Sunday 29 Nov 2026, 05:30 SAST.
    expect(measureAt("2026-11-29T03:30:00Z", {}).periods).toEqual({
      day: { start: "2026-11-28T03:00:00.000Z", end: "2026-11-29T03:00:00.000Z" },
      week: { start: "2026-11-22T22:00:00.000Z", end: "2026-11-29T03:00:00.000Z" },
      candidates: { start: "2026-11-22T22:00:00.000Z", end: "2026-11-29T03:00:00.000Z" },
    });
  });

  it("give the candidates the whole week before as well on a Monday", () => {
    // Monday 30 Nov 2026, 05:30 SAST, before Chief's weekly report.
    expect(measureAt("2026-11-30T03:30:00Z", {}).periods.candidates).toEqual({
      start: "2026-11-22T22:00:00.000Z",
      end: "2026-11-30T03:00:00.000Z",
    });
    // Tuesday 1 Dec 2026, 05:30 SAST: the week so far.
    expect(measureAt("2026-12-01T03:30:00Z", {}).periods.candidates.start).toBe(
      "2026-11-29T22:00:00.000Z",
    );
  });

  it("end at the day before's 05:00 when worked out before 05:00", () => {
    // Sunday 29 Nov 2026, 04:59 SAST: Saturday's 05:00 is the latest.
    expect(measureAt("2026-11-29T02:59:00Z", {}).periods.day).toEqual({
      start: "2026-11-27T03:00:00.000Z",
      end: "2026-11-28T03:00:00.000Z",
    });
  });

  it("end at 05:00 SAST even when the date in UTC is a day behind", () => {
    // Sunday 29 Nov 2026, 01:30 SAST, which is still Saturday in UTC.
    expect(measureAt("2026-11-28T23:30:00Z", {}).periods.day.end).toBe("2026-11-28T03:00:00.000Z");
  });

  it("start a new week at Monday 00:00 SAST", () => {
    // Monday 30 Nov 2026, 05:00 SAST, the week's first daily run.
    expect(measureAt("2026-11-30T03:00:00Z", {}).periods.week).toEqual({
      start: "2026-11-29T22:00:00.000Z",
      end: "2026-11-30T03:00:00.000Z",
    });
    // Monday 30 Nov 2026, 04:59 SAST: still the week before.
    expect(measureAt("2026-11-30T02:59:00Z", {}).periods.week.start).toBe(
      "2026-11-22T22:00:00.000Z",
    );
  });
});

describe("the sections", () => {
  it("are one per repo, in the Registry's order, and a total", () => {
    const measurements = measureAt("2026-11-29T03:30:00Z", {});

    expect(measurements.repos.map(({ repo }) => repo)).toEqual([HOME, MARKETPLACE]);
    expect(measurements.total.day).toEqual(measurements.repos[0]?.day);
    expect(measurements.now).toBe("2026-11-29T03:30:00.000Z");
  });
});

describe("the schedule file", () => {
  it("is read when it is as its schema says", () => {
    expect(() => measureAt("2026-11-29T03:30:00Z", {}, SCHEDULE)).not.toThrow();
  });

  it.each([
    ["a time that isn't HH:MM", { slots: [{ days: ["mon"], time: "5pm", budget: 2 }] }],
    ["a time with more after it", { slots: [{ days: ["mon"], time: "17:00pm", budget: 2 }] }],
    ["a time with more before it", { slots: [{ days: ["mon"], time: "at 17:00", budget: 2 }] }],
    ["an hour past 23", { slots: [{ days: ["mon"], time: "24:00", budget: 2 }] }],
    ["a day that isn't one", { slots: [{ days: ["monday"], time: "17:00", budget: 2 }] }],
    ["a slot on no day", { slots: [{ days: [], time: "17:00", budget: 2 }] }],
    ["a budget of none", { slots: [{ days: ["mon"], time: "17:00", budget: 0 }] }],
    ["no slots", { slots: [] }],
    ["another time zone", { timezone: "UTC" }],
    ["a field it doesn't know", { slot_length: 5 }],
    ["slots of no length", { slot_hours: 0 }],
    ["slots longer than a day", { slot_hours: 25 }],
    ["slots of part of an hour", { slot_hours: 4.5 }],
    ["no slot length", { slot_hours: undefined }],
    ["a routine at no time", { routines: { lead: [{ run: "triage", days: ["mon"] }] } }],
    ["a routine with no name", { routines: { lead: [{ run: "", at: "slots" }] } }],
    [
      "a routine at slots, after them",
      { routines: { chief: [{ run: "slot", at: "slots", minutes_before: -15 }] } },
    ],
  ])("is refused with %s", (_, change) => {
    expect(() => measureAt("2026-11-29T03:30:00Z", {}, { ...SCHEDULE, ...change })).toThrow(
      /docs\/team\/schedule\.yml is not as its schema says/,
    );
  });

  it("says what a time must look like", () => {
    const schedule = { ...SCHEDULE, slots: [{ days: ["mon"], time: "5pm", budget: 2 }] };

    expect(() => measureAt("2026-11-29T03:30:00Z", {}, schedule)).toThrow(
      /a time is HH:MM, 00:00 to 23:59/,
    );
  });
});
