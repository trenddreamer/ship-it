import { describe, expect, it } from "vitest";
import type { Comment, PullRequest, Run } from "./data.ts";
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
      "### Merge step",
      `## ${MARKETPLACE}`,
      "### Factory runs",
      "### Merge step",
      "## All repos",
      "### Factory runs",
      "### Merge step",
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
    expect(render(measureAt("2026-11-29T03:30:00Z", {}))).toContain("## Flags\n\nNone.\n");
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
          pulls: fixture<PullRequest[]>("merge-step/fixtures/pulls.json"),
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
});
