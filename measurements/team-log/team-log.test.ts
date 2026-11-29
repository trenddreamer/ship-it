import { describe, expect, it } from "vitest";
import type { Comment, TeamLogIssue } from "../data.ts";
import { render } from "../render.ts";
import { HOME, MARKETPLACE, SCHEDULE, fixture, flagged, measureAt, repo } from "../test-data.ts";

const MISSING = "Bot missing from the Team log";

// A real signed comment of the Team's, recorded from GitHub: Chief's
// "Started: agent:explore" on #84. Every bot acts through the Owner's account.
const [SIGNED] = fixture<Comment[]>("team-log/fixtures/signed-comment.json");

// Made up: no bot has noted a run yet. A run note as the charters ask for it
// (docs/team/README.md, "The Team log"), on the shape of the real comment.
const note = (role: string, run: string, created_at: string): Comment => ({
  ...SIGNED!,
  html_url: `https://github.com/${HOME}/issues/131#issuecomment-${Date.parse(created_at)}`,
  created_at,
  body: `Run: ${run}\nNothing to do.\n\n— ${role} (Marketplace Team)`,
});

// Made up: a Team log as the workflow opens it, on Monday 23 Nov at 00:00
// SAST. The tests' notes all go on it, whatever their week.
const teamLog = (comments: Comment[]): TeamLogIssue => ({
  number: 131,
  title: "Team log: week of 23 Nov 2026",
  html_url: `https://github.com/${HOME}/issues/131`,
  created_at: "2026-11-22T22:00:04Z",
  comments,
});

const home = (comments: Comment[]) => repo(HOME, { teamLogs: [teamLog(comments)] });

// Wednesday 2 Dec 2026, 05:30 SAST: the 24 hours are from Tuesday 05:00.
const WEDNESDAY_MORNING = "2026-12-02T03:30:00Z";
// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are from Saturday 05:00.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";

const bot = (measurements: ReturnType<typeof measureAt>, name: string, period: "day" | "week") =>
  measurements.repos[0]?.[period].teamLog.bots.find((runs) => runs.bot === name);

describe("The Team's schedule against the Team log", () => {
  it("expects Inspector 15 minutes before each weekday slot", () => {
    const measurements = measureAt(WEDNESDAY_MORNING, { home: home([]) });

    // 17:00 and 22:00 on Tuesday, 03:00 on Wednesday.
    expect(bot(measurements, "inspector", "day")?.missed).toEqual([
      { run: "inspection", at: "2026-12-01T14:45:00.000Z" },
      { run: "inspection", at: "2026-12-01T19:45:00.000Z" },
      { run: "inspection", at: "2026-12-02T00:45:00.000Z" },
    ]);
  });

  it("expects Inspector before each weekend slot, with no 03:00 slot", () => {
    const measurements = measureAt(SUNDAY_MORNING, { home: home([]) });

    // 07:00, 12:00, 17:00 and 22:00 on Saturday; nothing on Sunday at 02:45.
    expect(bot(measurements, "inspector", "day")?.missed).toEqual([
      { run: "inspection", at: "2026-11-28T04:45:00.000Z" },
      { run: "inspection", at: "2026-11-28T09:45:00.000Z" },
      { run: "inspection", at: "2026-11-28T14:45:00.000Z" },
      { run: "inspection", at: "2026-11-28T19:45:00.000Z" },
    ]);
  });

  it("counts a run noted 20 minutes after it was due as ran", () => {
    // Lead's triage, due Tuesday 06:00 and 13:00 SAST.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([
        note("Lead", "triage", "2026-12-01T04:20:00Z"),
        note("Lead", "triage", "2026-12-01T11:00:00Z"),
      ]),
    });

    expect(bot(measurements, "lead", "day")).toEqual({ bot: "lead", due: 2, ran: 2, missed: [] });
    expect(measurements.flags).not.toContainEqual(
      expect.objectContaining({ text: expect.stringContaining("Lead") }),
    );
  });

  it("flags a bot with no note within an hour of a run it was due", () => {
    // Lead's 06:00 triage noted at 07:01, and the 13:00 one at 13:00.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([
        note("Lead", "triage", "2026-12-01T05:01:00Z"),
        note("Lead", "triage", "2026-12-01T11:00:00Z"),
      ]),
    });

    expect(bot(measurements, "lead", "day")).toEqual({
      bot: "lead",
      due: 2,
      ran: 1,
      missed: [{ run: "triage", at: "2026-12-01T04:00:00.000Z" }],
    });
    expect(measurements.flags).toContainEqual({
      flag: "Bot missing from the Team log",
      text: "Lead has no note on the Team log within 60 minutes of 1 run it was due: triage at Tue 1 Dec 06:00.",
      links: [`https://github.com/${HOME}/issues/131`],
    });
  });

  it("never counts a note signed by one bot for another", () => {
    // Scout notes Lead's run.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([note("Scout", "triage", "2026-12-01T04:20:00Z")]),
    });

    expect(bot(measurements, "lead", "day")?.ran).toBe(0);
    expect(bot(measurements, "scout", "day")?.ran).toBe(0);
  });

  it("counts a note only for the run it names", () => {
    // Monday 30 Nov at 06:30: Chief's digest and its weekly report are both
    // due, and only the digest is noted.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([note("Chief", "digest", "2026-11-30T04:40:00Z")]),
    });

    expect(bot(measurements, "chief", "week")?.missed).toContainEqual({
      run: "weekly report",
      at: "2026-11-30T04:30:00.000Z",
    });
    expect(bot(measurements, "chief", "week")?.missed).not.toContainEqual({
      run: "digest",
      at: "2026-11-30T04:30:00.000Z",
    });
  });

  it("names the bots in the order of the schedule, with their week's runs", () => {
    // Monday 05:00 to Wednesday 05:00: two days of Scout's twice-daily
    // research, one noted.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([note("Scout", "research", "2026-11-30T03:35:00Z")]),
    });

    expect(measurements.repos[0]?.week.teamLog.bots.map((runs) => runs.bot)).toEqual([
      "scout",
      "lead",
      "designer",
      "chief",
      "inspector",
    ]);
    expect(bot(measurements, "scout", "week")).toMatchObject({ due: 4, ran: 1 });
  });

  it("does not yet count a run whose hour is not over", () => {
    // Made up: a routine due at 04:30, measured at 05:10.
    const schedule = {
      ...SCHEDULE,
      routines: { scout: [{ run: "research", days: ["wed"], times: ["04:30"] }] },
    };
    const measurements = measureAt("2026-12-02T03:10:00Z", { home: home([]) }, schedule);

    expect(bot(measurements, "scout", "day")).toEqual({
      bot: "scout",
      due: 1,
      ran: 0,
      missed: [],
    });
    expect(flagged(measurements, MISSING)).toEqual([]);
  });

  it("counts a note made a full hour after, and misses a run once its hour is over", () => {
    // Made up: a routine due at 04:00 on Wednesday, measured at 05:00.
    const schedule = {
      ...SCHEDULE,
      routines: { scout: [{ run: "research", days: ["wed"], times: ["04:00"] }] },
    };
    const at = (comments: Comment[]) =>
      bot(measureAt("2026-12-02T03:00:00Z", { home: home(comments) }, schedule), "scout", "day");

    expect(at([note("Scout", "research", "2026-12-02T03:00:00Z")])).toMatchObject({ ran: 1 });
    expect(at([note("Scout", "research", "2026-12-02T01:59:00Z")])).toMatchObject({
      ran: 0,
      missed: [{ run: "research", at: "2026-12-02T02:00:00.000Z" }],
    });
  });

  it("counts a run due as the 24 hours start, and not one due as they end", () => {
    // Made up: a routine at 05:00 on Tuesday and Wednesday.
    const schedule = {
      ...SCHEDULE,
      routines: { scout: [{ run: "research", days: ["tue", "wed"], times: ["05:00"] }] },
    };
    const measurements = measureAt(WEDNESDAY_MORNING, { home: home([]) }, schedule);

    expect(bot(measurements, "scout", "day")?.missed).toEqual([
      { run: "research", at: "2026-12-01T03:00:00.000Z" },
    ]);
  });

  it("reads a note with loose spacing and Windows line ends", () => {
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([
        {
          ...note("Lead", "triage", "2026-12-01T04:20:00Z"),
          body: "Run:  Triage \r\nNothing to do.\r\n\r\n— Lead (Marketplace Team) \r\n\r\n",
        },
      ]),
    });

    expect(bot(measurements, "lead", "day")?.ran).toBe(1);
  });

  it("does not count a note whose first line names no run", () => {
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: home([
        {
          ...note("Lead", "triage", "2026-12-01T04:20:00Z"),
          body: "Last Run: triage\n\n— Lead (Marketplace Team)",
        },
      ]),
    });

    expect(bot(measurements, "lead", "day")?.ran).toBe(0);
  });

  it("names every run a bot missed in its Flag", () => {
    const measurements = measureAt(WEDNESDAY_MORNING, { home: home([]) });

    expect(measurements.flags).toContainEqual({
      flag: "Bot missing from the Team log",
      text: "Lead has no note on the Team log within 60 minutes of 2 runs it was due: triage at Tue 1 Dec 06:00, triage at Tue 1 Dec 13:00.",
      links: [`https://github.com/${HOME}/issues/131`],
    });
  });

  it("does not count the runs due before the first Team log was opened", () => {
    // Made up: the first Team log, opened on Monday 30 Nov at 00:00 SAST.
    const first = repo(HOME, {
      teamLogs: [{ ...teamLog([]), created_at: "2026-11-29T22:00:04Z" }],
    });

    // Measured on Monday at 05:30: Inspector's run at 02:45 on Monday, not
    // its four on Sunday.
    expect(bot(measureAt("2026-11-30T03:30:00Z", { home: first }), "inspector", "day")).toEqual({
      bot: "inspector",
      due: 1,
      ran: 0,
      missed: [{ run: "inspection", at: "2026-11-30T00:45:00.000Z" }],
    });
    expect(flagged(measureAt(SUNDAY_MORNING, { home: first }), MISSING)).toEqual([]);
    expect(flagged(measureAt(SUNDAY_MORNING, {}), MISSING)).toEqual([]);
  });

  it("shows each bot's runs in a table, and the runs it missed", () => {
    const markdown = render(
      measureAt(WEDNESDAY_MORNING, {
        home: home([note("Lead", "triage", "2026-12-01T04:20:00Z")]),
      }),
    );

    expect(markdown).toContain("| lead | 2 | 1 | 1 | 4 | 1 | 3 |");
    expect(markdown).toContain("- lead: triage, due Tue 1 Dec 13:00");
    expect(markdown).toContain("Counted in the Home repo's section, where the Team log is.");
  });

  it("sets each bot's runs last week against the week before on Monday", () => {
    // Monday 30 Nov, 05:30 SAST. Last week Lead was due twice a day, and
    // noted one run; the week before, no Team log was open yet.
    const measurements = measureAt("2026-11-30T03:30:00Z", {
      home: home([note("Lead", "triage", "2026-11-24T04:05:00Z")]),
    });

    expect(
      measurements.comparison?.measures.filter(({ measure }) => measure.startsWith("Lead")),
    ).toEqual([
      { family: "The Team's runs", measure: "Lead runs due", weekBefore: 0, lastWeek: 14 },
      { family: "The Team's runs", measure: "Lead runs noted", weekBefore: 0, lastWeek: 1 },
      { family: "The Team's runs", measure: "Lead runs missed", weekBefore: 0, lastWeek: 13 },
    ]);
  });

  it("counts the Team in the Home repo's section only", () => {
    const measurements = measureAt(WEDNESDAY_MORNING, { home: home([]) });

    expect(measurements.repos[1]?.repo).toBe(MARKETPLACE);
    expect(measurements.repos[1]?.day.teamLog.bots).toEqual([]);
    expect(measurements.total.day.teamLog.bots).toHaveLength(5);
  });
});
