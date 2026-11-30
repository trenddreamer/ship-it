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

// Made up: the Team logs as the workflow opens them, at 00:00 SAST on Monday
// 23 Nov (#131) and Monday 30 Nov (#140).
const WEEK_OF_23_NOV = "2026-11-22T22:00:04Z";
const WEEK_OF_30_NOV = "2026-11-29T22:00:04Z";
const teamLog = (opened: string, comments: Comment[]): TeamLogIssue => {
  const number = opened === WEEK_OF_23_NOV ? 131 : 140;
  return {
    number,
    title: `Team log: week of ${opened === WEEK_OF_23_NOV ? "23" : "30"} Nov 2026`,
    html_url: `https://github.com/${HOME}/issues/${number}`,
    created_at: opened,
    comments,
  };
};

// Both weeks' Team logs, each note on the one open when it was made, as a
// bot makes it.
const home = (comments: Comment[]) =>
  repo(HOME, {
    teamLogs: [
      teamLog(
        WEEK_OF_23_NOV,
        comments.filter(({ created_at }) => created_at < WEEK_OF_30_NOV),
      ),
      teamLog(
        WEEK_OF_30_NOV,
        comments.filter(({ created_at }) => created_at >= WEEK_OF_30_NOV),
      ),
    ],
  });
const LOG_131 = `https://github.com/${HOME}/issues/131`;
const LOG_140 = `https://github.com/${HOME}/issues/140`;
const NO_LOG = "No Team log";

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
      links: [LOG_140],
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
          body: "Run:  Triage \r\nNothing to do.\r\n\r\n  — Lead (Marketplace Team) \r\n\r\n",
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
      links: [LOG_140],
    });
  });

  it("does not count the runs due before the first Team log was opened", () => {
    // Made up: the first Team log, opened on Monday 30 Nov at 00:00 SAST.
    const first = repo(HOME, {
      teamLogs: [teamLog(WEEK_OF_30_NOV, [])],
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

  it("counts a note only on the Team log of the week the run was due", () => {
    // Lead's triage due Monday 30 Nov at 06:00 SAST, noted at 06:20 on last
    // week's log, then on this week's.
    const lead = note("Lead", "triage", "2026-11-30T04:20:00Z");
    const onLastWeeks = repo(HOME, {
      teamLogs: [teamLog(WEEK_OF_23_NOV, [lead]), teamLog(WEEK_OF_30_NOV, [])],
    });
    const onThisWeeks = repo(HOME, {
      teamLogs: [teamLog(WEEK_OF_23_NOV, []), teamLog(WEEK_OF_30_NOV, [lead])],
    });

    expect(bot(measureAt(WEDNESDAY_MORNING, { home: onLastWeeks }), "lead", "week")?.ran).toBe(0);
    expect(bot(measureAt(WEDNESDAY_MORNING, { home: onThisWeeks }), "lead", "week")?.ran).toBe(1);
  });

  it("links the Team log of the week a missed run was due", () => {
    // Monday 30 Nov, 05:30 SAST: the 24 hours hold Sunday's runs, on last
    // week's log, and Monday's 02:45 inspection, on this week's.
    const measurements = measureAt("2026-11-30T03:30:00Z", { home: home([]) });

    expect(flagged(measurements, MISSING)).toContainEqual(
      expect.objectContaining({
        text: expect.stringMatching(/^Inspector /),
        links: [LOG_131, LOG_140],
      }),
    );
    expect(flagged(measurements, MISSING)).toContainEqual(
      expect.objectContaining({ text: expect.stringMatching(/^Lead /), links: [LOG_131] }),
    );
  });

  it("flags no Team log for the week, once, instead of every run due in it", () => {
    // Wednesday 2 Dec with only last week's log: Tuesday's runs had no log
    // to be noted on.
    const measurements = measureAt(WEDNESDAY_MORNING, {
      home: repo(HOME, { teamLogs: [teamLog(WEEK_OF_23_NOV, [])] }),
    });

    expect(flagged(measurements, NO_LOG)).toEqual([
      {
        flag: NO_LOG,
        text: "This week's Team log, `Team log: week of 30 Nov 2026`, isn't open, so the runs due this week can't be noted, and none is counted as missed.",
        links: [`https://github.com/${HOME}/actions/workflows/measurements.yml`],
      },
    ]);
    expect(flagged(measurements, MISSING)).toEqual([]);
    expect(bot(measurements, "lead", "day")).toEqual({ bot: "lead", due: 0, ran: 0, missed: [] });
  });

  it("doesn't flag no Team log while this week's is open, or in its first hour", () => {
    expect(flagged(measureAt(WEDNESDAY_MORNING, { home: home([]) }), NO_LOG)).toEqual([]);
    // Monday 30 Nov, 00:59 SAST, with no log yet; and at 01:00.
    const lastWeeks = repo(HOME, { teamLogs: [teamLog(WEEK_OF_23_NOV, [])] });
    expect(flagged(measureAt("2026-11-29T22:59:00Z", { home: lastWeeks }), NO_LOG)).toEqual([]);
    expect(flagged(measureAt("2026-11-29T23:00:00Z", { home: lastWeeks }), NO_LOG)).toHaveLength(1);
  });

  it("doesn't take another week's Team log, or one opened after now, for this week's", () => {
    // Made up: the 30 Nov log opened only on Wednesday at 06:00 SAST.
    const late = repo(HOME, {
      teamLogs: [{ ...teamLog(WEEK_OF_30_NOV, []), created_at: "2026-12-02T04:00:00Z" }],
    });

    expect(flagged(measureAt(WEDNESDAY_MORNING, { home: late }), NO_LOG)).toHaveLength(1);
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
