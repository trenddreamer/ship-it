import { describe, expect, it } from "vitest";
import { type CiJob, type CiRun, ciSection, ciState, verdictCi } from "./ci-result.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";

const run = (over: Partial<CiRun>): CiRun => ({
  name: "CI",
  html_url: "https://github.com/o/r/actions/runs/1",
  status: "completed",
  conclusion: "success",
  jobs: [],
  ...over,
});

const journeyFailed: CiJob = {
  name: "check",
  conclusion: "failure",
  steps: [
    { name: "Install dependencies", conclusion: "success" },
    { name: "Journey", conclusion: "failure" },
    { name: "Upload the journey's traces", conclusion: "success" },
  ],
};

describe("ciState", () => {
  it("is none with no runs", () => {
    expect(ciState([])).toBe("none");
  });

  it("passes when every run finished green", () => {
    expect(ciState([run({}), run({ conclusion: "skipped" }), run({ conclusion: "neutral" })])).toBe(
      "passed",
    );
  });

  it.each(["failure", "timed_out", "startup_failure", "action_required"])(
    "fails on a run that finished %s",
    (conclusion) => {
      expect(ciState([run({}), run({ conclusion })])).toBe("failed");
    },
  );

  it("fails on a red run even while another is still running", () => {
    expect(
      ciState([run({ status: "in_progress", conclusion: null }), run({ conclusion: "failure" })]),
    ).toBe("failed");
  });

  it.each(["queued", "in_progress", "waiting", "pending"])(
    "is running while a run is %s",
    (status) => {
      expect(ciState([run({}), run({ status, conclusion: null })])).toBe("running");
    },
  );

  it("is unfinished when a run was cancelled and none is red or running", () => {
    expect(ciState([run({}), run({ conclusion: "cancelled" })])).toBe("unfinished");
  });

  it("reads a conclusion only once its run has completed", () => {
    expect(ciState([run({ status: "in_progress", conclusion: "failure" })])).toBe("running");
  });
});

describe("ciSection", () => {
  it("names the failed steps of each red run, under a FAILED heading", () => {
    const section = ciSection(SHA, [
      run({ conclusion: "failure", jobs: [journeyFailed] }),
      run({ name: "Lint", html_url: "https://github.com/o/r/actions/runs/2" }),
    ]);
    expect(section).toBe(
      [
        "## CI: FAILED",
        "CI failed on `0123456`, the commit this review read, so it can't pass:",
        "- [CI](https://github.com/o/r/actions/runs/1): check › Journey",
      ].join("\n"),
    );
  });

  it("lists every failed step of every failed job, and skips the green jobs", () => {
    const section = ciSection(SHA, [
      run({
        conclusion: "failure",
        jobs: [
          journeyFailed,
          {
            name: "build",
            conclusion: "timed_out",
            steps: [{ name: "Build", conclusion: "timed_out" }],
          },
          {
            name: "docs",
            conclusion: "success",
            steps: [{ name: "Spell", conclusion: "failure" }],
          },
        ],
      }),
    ]);
    expect(section).toContain(": check › Journey, build › Build");
    expect(section).not.toContain("Spell");
  });

  it("links a red run with no failed step it can name", () => {
    expect(ciSection(SHA, [run({ conclusion: "startup_failure" })])).toContain(
      "\n- [CI](https://github.com/o/r/actions/runs/1)",
    );
    expect(ciSection(SHA, [run({ conclusion: "startup_failure" })])).not.toContain("):");
  });

  it("says CI is still running, with a link to each run", () => {
    expect(
      ciSection(SHA, [
        run({ status: "in_progress", conclusion: null }),
        run({ name: "Lint", html_url: "https://github.com/o/r/actions/runs/2" }),
      ]),
    ).toBe(
      "## CI: RUNNING\nCI was still running on `0123456`, the commit this review read, when the review finished: [CI](https://github.com/o/r/actions/runs/1), [Lint](https://github.com/o/r/actions/runs/2). Its result decides the merge.",
    );
  });

  it("says CI passed", () => {
    expect(ciSection(SHA, [run({})])).toBe(
      "## CI: PASSED\nCI passed on `0123456`, the commit this review read.",
    );
  });

  it("says CI was cancelled before it finished", () => {
    expect(ciSection(SHA, [run({ conclusion: "cancelled" })])).toBe(
      "## CI: DID NOT FINISH\nCI on `0123456`, the commit this review read, was cancelled before it finished: [CI](https://github.com/o/r/actions/runs/1).",
    );
  });

  it("says no CI run had started", () => {
    expect(ciSection(SHA, [])).toBe(
      "## CI: NOT STARTED\nNo CI run had started on `0123456`, the commit this review read, when the review finished.",
    );
  });
});

describe("verdictCi", () => {
  // The end of a real verdict, on Marketplace PR #12 (29 Nov 2026), after #95.
  const PR_12 = [
    "## Rules this review wanted and could not find",
    "- **No rule says how a test names a fixture.**",
    "",
    "## CI: PASSED",
    "CI passed on `269403a`, the commit this review read.",
    "This review pushed fixes, so CI runs again on them.",
    "",
    "---",
    "",
    "Reviewed by the Factory's review workflow, for trenddreamer/ship-it#113 — [logs](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46277152949).",
  ].join("\n");

  it("reads the state and the commit a real verdict's CI section names", () => {
    expect(verdictCi(PR_12)).toEqual({ state: "passed", sha: "269403a" });
  });

  it.each([
    ["failed", [run({ conclusion: "failure", jobs: [journeyFailed] })]],
    ["running", [run({ status: "in_progress", conclusion: null })]],
    ["passed", [run({})]],
    ["unfinished", [run({ conclusion: "cancelled" })]],
    ["none", []],
  ] as const)("reads back the %s section ciSection writes", (state, runs) => {
    expect(verdictCi(`## Standards: PASS\n\n${ciSection(SHA, [...runs])}\n`)).toEqual({
      state,
      sha: "0123456",
    });
  });

  it("reads the workflow's UNKNOWN section, which names no commit", () => {
    expect(
      verdictCi(
        "## Spec: PASS\n\n## CI: UNKNOWN\nThe review could not read CI on the commit it read. See the logs.\n",
      ),
    ).toEqual({ state: "unknown" });
  });

  it("finds no CI section in a verdict from before #95", () => {
    expect(verdictCi("## Standards: PASS\nFine.\n\n## Spec: PASS\nDone.\n")).toBeUndefined();
  });

  it("reads only a heading at the start of a line", () => {
    expect(verdictCi("The heading `## CI: FAILED` is the workflow's.")).toBeUndefined();
  });
});
