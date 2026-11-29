import { describe, expect, it } from "vitest";
import type { Comment, Issue, IssueEvent, Run } from "./data.ts";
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
      "### The Team's work",
      "### The Owner's decisions",
      `## ${MARKETPLACE}`,
      "### Factory runs",
      "### The Team's work",
      "### The Owner's decisions",
      "## All repos",
      "### Factory runs",
      "### The Team's work",
      "### The Owner's decisions",
    ]);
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
    const home = repo(HOME, { issues: fixture<Issue[]>("team-work/fixtures/home-issues.json") });

    expect(render(measureAt("2026-11-29T03:30:00Z", { home }))).toContain("## Flags\n\nNone.\n");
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
