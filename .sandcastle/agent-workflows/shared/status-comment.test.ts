import { describe, expect, it } from "vitest";
import { STATUS_MARKER, statusRuns } from "./status-comment.ts";

describe("statusRuns", () => {
  it("reads the run an explore failure links, in the Enrolled repo", () => {
    // Recorded: trenddreamer/ship-it#71, 28 Nov 2026.
    const body =
      "Explore run **failed** — [logs](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147395933). Re-add `agent:explore` to retry. <!-- factory:status -->";

    expect(statusRuns(body)).toEqual([
      { repo: "trenddreamer/ship-it-marketplace", id: 46147395933 },
    ]);
  });

  it("reads only the run from a review's comment, not its pull request or verdict", () => {
    // Recorded: trenddreamer/ship-it#90, 28 Nov 2026.
    const body =
      "Review of https://github.com/trenddreamer/ship-it-marketplace/pull/5: **failure**, with no verdict. [The verdict](https://github.com/trenddreamer/ship-it-marketplace/pull/5#issuecomment-7243381074). [Logs](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46172722632). Add `agent:review` to this Ticket to retry. <!-- factory:status -->";

    expect(statusRuns(body)).toEqual([
      { repo: "trenddreamer/ship-it-marketplace", id: 46172722632 },
    ]);
  });

  it("reads every run a comment links", () => {
    const body = `[a](https://github.com/o/r/actions/runs/1) and [b](https://github.com/o/r/actions/runs/22/job/3) ${STATUS_MARKER}`;

    expect(statusRuns(body)).toEqual([
      { repo: "o/r", id: 1 },
      { repo: "o/r", id: 22 },
    ]);
  });

  it("reads nothing from a comment that isn't the Factory's status", () => {
    expect(statusRuns("Failed again: https://github.com/o/r/actions/runs/1")).toEqual([]);
  });

  it("reads nothing from a status with no run", () => {
    expect(statusRuns(`**Refused by the Registry.** No \`repo:\` label. ${STATUS_MARKER}`)).toEqual(
      [],
    );
  });
});
