import { describe, expect, it } from "vitest";
import type { Comment, Issue, IssueEvent, Pull, Run } from "./data.ts";
import { render } from "./render.ts";
import { HOME, MARKETPLACE, fixture, measureAt, repo } from "./test-data.ts";

const run = (name: string): Run => fixture<Run>(`factory-runs/fixtures/${name}.json`);

// Saturday 28 Nov 2026 in the Marketplace, measured on Sunday at 05:30 SAST.
const measurements = measureAt("2026-11-29T03:30:00Z", {
  marketplace: repo(MARKETPLACE, {
    runs: [run("ship-it-marketplace-46147395933"), run("ship-it-marketplace-46147931532")],
  }),
});

const headings = (markdown: string): string[] =>
  markdown.split("\n").filter((line) => line.startsWith("#"));

describe("measurements.md", () => {
  it("shows the Flags first, then each repo's section, then the total", () => {
    expect(headings(render(measurements))).toEqual([
      "# Measurements",
      "## Flags",
      `## ${HOME}`,
      "### Factory runs",
      "### Slots and usage limits",
      "### Merge step",
      "### The Team's work",
      "### The Owner's decisions",
      "### The Team's runs",
      `## ${MARKETPLACE}`,
      "### Factory runs",
      "### Slots and usage limits",
      "### Merge step",
      "### The Team's work",
      "### The Owner's decisions",
      "### The Team's runs",
      "## All repos",
      "### Factory runs",
      "### Slots and usage limits",
      "### Merge step",
      "### The Team's work",
      "### The Owner's decisions",
      "### The Team's runs",
      "## Candidates",
      "### Rounds",
      "### Reviews against a Decision",
      "### Findings that keep coming back",
      "### The Owner's corrections",
    ]);
  });

  it("lists the candidates with their links, rounds by Ticket, after the total", () => {
    const markdown = render(
      measureAt("2026-11-30T03:30:00Z", {
        home: repo(HOME, {
          comments: fixture<Comment[]>("candidates/fixtures/home-comments.json").filter(
            ({ html_url }) => html_url.includes("/issues/84#") || html_url.includes("/issues/56#"),
          ),
        }),
        marketplace: repo(MARKETPLACE, {
          pulls: fixture<Pull[]>("candidates/fixtures/pulls.json").filter(
            ({ number }) => number === 7,
          ),
        }),
      }),
    );

    expect(markdown).toContain(
      [
        "## Candidates",
        "",
        "For judgement, not counted: from Mon 23 Nov 00:00 to Mon 30 Nov 05:00.",
        "",
        "### Rounds",
        "",
        `- ${HOME}#84:`,
        `  - ${HOME}#84: Inspector: send back [link](https://github.com/trenddreamer/ship-it/issues/84#issuecomment-7250831258)`,
        `  - ${MARKETPLACE}#7: Closed unmerged [link](https://github.com/trenddreamer/ship-it-marketplace/pull/7)`,
        "",
        "### Reviews against a Decision",
        "",
        "None.",
        "",
        "### Findings that keep coming back",
        "",
        "None.",
        "",
        "### The Owner's corrections",
        "",
        `- ${HOME}#56: Unsigned comment [link](https://github.com/trenddreamer/ship-it/issues/56#issuecomment-7239281095)`,
        "",
      ].join("\n"),
    );
  });

  it("says when and over what it was worked out, in SAST", () => {
    expect(render(measurements)).toContain(
      "Worked out on Sun 29 Nov 2026 at 05:30 SAST, for the 24 hours from Sat 28 Nov 05:00 to Sun 29 Nov 05:00, and the week so far from Mon 23 Nov 00:00.",
    );
  });

  it("lists each Flag with its links", () => {
    expect(render(measurements)).toContain(
      "## Flags\n\n- **Same failure cause**: `explore / apply › Check the plan` failed 2 runs in the 24 hours. " +
        "[1](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147395933), " +
        "[2](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147931532)\n",
    );
  });

  it("says when there are no Flags", () => {
    // The nine Tickets waiting on 29 Nov: a ready queue that raises no Flag.
    // Made up: the week's Team log, opened late, on Sunday at 05:00 SAST, so
    // no run of the 24 hours was due on it.
    const home = repo(HOME, {
      issues: fixture<Issue[]>("team-work/fixtures/home-issues.json"),
      teamLogs: [
        {
          number: 131,
          title: "Team log: week of 23 Nov 2026",
          html_url: `https://github.com/${HOME}/issues/131`,
          created_at: "2026-11-29T03:00:00Z",
          comments: [],
        },
      ],
    });

    expect(render(measureAt("2026-11-29T03:30:00Z", { home }))).toContain("## Flags\n\nNone.\n");
  });

  it("sets last week against the week before after the total, on a Monday", () => {
    // Monday 30 Nov 2026, 05:30 SAST. Last week: two explore runs, one of
    // 2.1 minutes and one that failed in 4 seconds, and a review of 3.8.
    const monday = render(
      measureAt("2026-11-30T03:30:00Z", {
        home: repo(HOME, { runs: [run("ship-it-45993173416")] }),
        marketplace: repo(MARKETPLACE, {
          runs: [run("ship-it-marketplace-46140287188"), run("ship-it-marketplace-46277152949")],
        }),
      }),
    );

    expect(headings(monday).slice(-18, -5)).toEqual([
      "### Factory runs",
      "### Slots and usage limits",
      "### Merge step",
      "### The Team's work",
      "### The Owner's decisions",
      "### The Team's runs",
      "## Monday's comparison",
      "### Factory runs",
      "### Slots and usage limits",
      "### Merge step",
      "### The Team's work",
      "### The Owner's decisions",
      "### The Team's runs",
    ]);
    expect(monday).toContain(
      [
        "## Monday's comparison",
        "",
        "Last week, from Mon 23 Nov 00:00 to Mon 30 Nov 00:00, against the week before, from Mon 16 Nov 00:00, for every repo together.",
        "",
        "### Factory runs",
        "",
        "| | Week before | Last week | Change |",
        "|---|---|---|---|",
        "| Explore runs | 0 | 2 | +2 |",
        "| Explore runs failed | 0 | 1 | +1 |",
        "| Explore minutes | 0 | 2.2 | +2.2 |",
      ].join("\n"),
    );
    expect(monday).toContain("| Implement runs | 0 | 0 | 0 |");
    expect(monday).toContain("| Every workflow's minutes | 0 | 6 | +6 |");
  });

  it("shows a fall from the week before as a negative change", () => {
    // Monday 7 Dec 2026, 05:30 SAST: the same runs are now the week before.
    const nextMonday = render(
      measureAt("2026-12-07T03:30:00Z", {
        home: repo(HOME, { runs: [run("ship-it-45993173416")] }),
        marketplace: repo(MARKETPLACE, { runs: [run("ship-it-marketplace-46277152949")] }),
      }),
    );

    expect(nextMonday).toContain("| Review minutes | 3.8 | 0 | -3.8 |");
    expect(nextMonday).toContain("| Every workflow's minutes | 5.9 | 0 | -5.9 |");
  });

  it("has no comparison on any other day", () => {
    expect(render(measurements)).not.toContain("Monday's comparison");
  });

  it("shows a repo's Factory runs by kind and its failures by cause", () => {
    expect(render(measurements)).toContain(
      [
        "| Explore | 2 (2 failed), 6.6 min | 2 (2 failed), 6.6 min |",
        "| Implement | 0 (0 failed), 0 min | 0 (0 failed), 0 min |",
        "| Review | 0 (0 failed), 0 min | 0 (0 failed), 0 min |",
        "| Every workflow's minutes | 6.6 min | 6.6 min |",
        "",
        "Failures by cause in the 24 hours:",
        "",
        "- `explore / apply › Check the plan`: 2, [run](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147395933), [run](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147931532)",
      ].join("\n"),
    );
    expect(render(measurements)).toContain("Failures by cause in the 24 hours: none.");
  });

  it("shows a repo's merges and each wait for Inspector", () => {
    const merges = render(
      measureAt("2026-11-29T03:30:00Z", {
        marketplace: repo(MARKETPLACE, {
          pulls: fixture<Pull[]>("merge-step/fixtures/pulls.json"),
          comments: fixture<Comment[]>("merge-step/fixtures/pr-comments.json"),
        }),
      }),
    );
    expect(merges).toContain(
      [
        "| Pull requests merged | 4 | 4 |",
        "| Waits for Inspector ended | 1 | 1 |",
        "| Longest wait for Inspector | 1 h 45 min | 1 h 45 min |",
        "| Passing verdicts on red CI | 0 | 0 |",
        "| Passing verdicts not judged (no CI section) | 4 | 4 |",
        "",
        "Waits for Inspector in the week so far:",
        "",
        "- [#2](https://github.com/trenddreamer/ship-it-marketplace/pull/2): 1 h 45 min, [verdict](https://github.com/trenddreamer/ship-it-marketplace/pull/2#issuecomment-7242719660) to [Owner](https://github.com/trenddreamer/ship-it-marketplace/pull/2#issuecomment-7244065817)",
        "",
        "Passing verdicts on red CI in the week so far: none.",
      ].join("\n"),
    );
  });

  it("shows the Team's work, with the ready queue as it is now", () => {
    const home = repo(HOME, { issues: fixture<Issue[]>("team-work/fixtures/home-issues.json") });

    expect(render(measureAt("2026-11-29T03:30:00Z", { home }))).toContain(
      [
        "| Ideas filed | 0 | 0 |",
        "| Ideas turned into Tickets | 0 | 0 |",
        "| Ideas declined | 0 | 0 |",
        "| Design Tickets filed | 0 | 0 |",
        "| Design Tickets merged | 0 | 0 |",
        "| `DESIGN.md` PRs opened | 0 | 0 |",
        "| `DESIGN.md` PRs merged | 0 | 0 |",
        "",
        "Tickets waiting at `ready-for-agent` now: 9.",
      ].join("\n"),
    );
  });

  it("shows the Owner's decisions, and how long each waited", () => {
    const comments = fixture<Comment[]>("owner-decisions/fixtures/home-comments.json");
    const events = fixture<IssueEvent[]>("owner-decisions/fixtures/home-events.json");
    const home = repo(HOME, { comments, events });

    expect(render(measureAt("2026-11-29T03:30:00Z", { home }))).toContain(
      [
        "| Tickets sent to the Owner | 1 | 1 |",
        "| Decisions made | 1 | 1 |",
        "",
        "How long the decisions made in the 24 hours waited:",
        "",
        "- 0.1 hours, [question](https://github.com/trenddreamer/ship-it/issues/71#issuecomment-7244064653)",
      ].join("\n"),
    );
  });
});
