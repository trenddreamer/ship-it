import { describe, expect, it } from "vitest";
import type { Comment, IssueEvent } from "../data.ts";
import { render } from "../render.ts";
import { HOME, fixture, measureAt, repo } from "../test-data.ts";

// Saturday 28 Nov 2026, measured on Sunday at 05:30 SAST.
const markdown = render(
  measureAt("2026-11-29T03:30:00Z", {
    home: repo(HOME, {
      events: fixture<IssueEvent[]>("slots/fixtures/label-events.json"),
      comments: fixture<Comment[]>("slots/fixtures/chief-comments.json"),
    }),
  }),
);

describe("measurements.md's slots and usage limits", () => {
  it("shows the starts and limits for the 24 hours and the week so far", () => {
    expect(markdown).toContain(
      [
        "| Started by Chief in a slot | 9 (3 retries) | 9 (3 retries) |",
        "| Started outside a slot | 0 | 0 |",
        "| Started over a slot's budget | 3 | 3 |",
        "| Started by the Owner, in no slot | 3 | 3 |",
        "| Five-hour limits | 0 | 0 |",
      ].join("\n"),
    );
  });

  it("lists each slot's starts, and what went over its budget, with Chief's notes", () => {
    expect(markdown).toContain(
      "- Sat 28 Nov 22:00, budget 2: 3 Tickets, [#90](https://github.com/trenddreamer/ship-it/issues/90#issuecomment-7245972780) (retry), ",
    );
    expect(markdown).toContain(
      "- Over the Sat 28 Nov 22:00 slot's budget: [#84](https://github.com/trenddreamer/ship-it/issues/84#issuecomment-7246049704) (retry)",
    );
    expect(markdown).toContain("Usage limits in the 24 hours: none.");
  });
});
