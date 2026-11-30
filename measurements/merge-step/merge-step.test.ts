import { describe, expect, it } from "vitest";
import type { CheckRun, Comment, Pull } from "../data.ts";
import { MARKETPLACE, fixture, flagged, measureAt, repo } from "../test-data.ts";

// The Marketplace's twelve pull requests, as they stood on 29 Nov 2026.
const PULLS = fixture<Pull[]>("merge-step/fixtures/pulls.json");
// Every comment on them but Vercel's, to 29 Nov 2026: the Factory's verdicts
// (their reasoning cut to its first sentence) and the Team's comments,
// Inspector's decisions among them.
const COMMENTS = fixture<Comment[]>("merge-step/fixtures/pr-comments.json");
// The check-runs on 9a07b96 and 5f54d08 (PR #7, `check` failed) and 269403a
// (PR #12, `check` passed), each with Vercel's.
const CHECK_RUNS = fixture<CheckRun[]>("merge-step/fixtures/check-runs.json");

// Monday 30 Nov 2026, 05:30 SAST: the 24 hours are Sunday 29 Nov's.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";
// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are Saturday 28 Nov's, and
// the week so far runs from Monday 23 Nov.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";

// A recorded comment, by its id.
const recorded = (id: string): Comment => {
  const comment = COMMENTS.find(({ html_url }) => html_url.endsWith(`#issuecomment-${id}`));
  if (!comment) throw new Error(`No recorded comment ${id}`);
  return comment;
};
const PR_6_VERDICT = "7246175132";
const PR_7_VERDICT = "7246328879";
const PR_12_VERDICT = "7257962634";

const MARKETPLACE_DATA = repo(MARKETPLACE, {
  pulls: PULLS,
  comments: COMMENTS,
  checkRuns: CHECK_RUNS,
});

const marketplace = (measurements: ReturnType<typeof measureAt>) =>
  measurements.repos.find((section) => section.repo === MARKETPLACE);

// What ended PR #6's wait on Sunday, with Inspector's decision (made up)
// written as `body`.
const decidedOn6 = (body: string) =>
  marketplace(
    measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        pulls: PULLS,
        comments: COMMENTS.map((comment) =>
          comment.html_url.endsWith("-7250828265") ? { ...comment, body } : comment,
        ),
      }),
    }),
  )?.day.mergeStep.waits.find(({ pr }) => pr.endsWith("/6"))?.decided;

describe("The merge step", () => {
  it("counts the pull requests merged in each repo, and not those closed unmerged", () => {
    // Sunday from 05:00: #6, #8, #9, #10, #11 and #12. #7 was closed
    // unmerged that morning, and #5 too.
    const measurements = measureAt(MONDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.day.mergeStep.merged).toBe(6);
    expect(measurements.repos[0]?.day.mergeStep.merged).toBe(0);
    expect(measurements.total.day.mergeStep.merged).toBe(6);
  });

  it("counts the week's merges to its last 05:00", () => {
    // The week to Sunday 05:00: #1 to #4, all on Saturday.
    const measurements = measureAt(SUNDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.week.mergeStep.merged).toBe(4);
  });

  it("measures the wait for Inspector from the passing verdict to Inspector's decision", () => {
    // Saturday night's three passing verdicts, decided at Inspector's run
    // on Sunday morning. #5's second decision, `send back`, is not a second
    // wait. #8, #9 and #12 passed and were merged with no decision.
    const measurements = measureAt(MONDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.day.mergeStep.waits).toEqual([
      {
        pr: `https://github.com/${MARKETPLACE}/pull/6`,
        verdict: `https://github.com/${MARKETPLACE}/pull/6#issuecomment-7246175132`,
        decision: `https://github.com/${MARKETPLACE}/pull/6#issuecomment-7250828265`,
        decided: "merge",
        at: "2026-11-29T04:43:55Z",
        minutes: 425,
      },
      {
        pr: `https://github.com/${MARKETPLACE}/pull/7`,
        verdict: `https://github.com/${MARKETPLACE}/pull/7#issuecomment-7246328879`,
        decision: `https://github.com/${MARKETPLACE}/pull/7#issuecomment-7250831564`,
        decided: "send back",
        at: "2026-11-29T04:44:15Z",
        minutes: 412,
      },
      {
        pr: `https://github.com/${MARKETPLACE}/pull/5`,
        verdict: `https://github.com/${MARKETPLACE}/pull/5#issuecomment-7246116860`,
        decision: `https://github.com/${MARKETPLACE}/pull/5#issuecomment-7250835891`,
        decided: "Owner",
        at: "2026-11-29T04:44:41Z",
        minutes: 430,
      },
    ]);
  });

  it("counts a wait in the period of Inspector's decision", () => {
    // PR #2 passed at 19:03 SAST on Saturday, and Inspector asked the Owner
    // at 20:48. Its `merged at` after his answer is not a second wait.
    // Inspector's decisions on PR #4, a DESIGN.md PR, follow no verdict.
    const measurements = measureAt(SUNDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.day.mergeStep.waits).toEqual([
      expect.objectContaining({ pr: `https://github.com/${MARKETPLACE}/pull/2`, minutes: 105 }),
    ]);
    expect(measurements.total.week.mergeStep.waits).toHaveLength(1);
  });

  it("measures no wait from a verdict that asked for changes", () => {
    // Made up: PR #6's passing verdict, followed by one asking for changes.
    const changes: Comment = {
      ...recorded(PR_6_VERDICT),
      created_at: "2026-11-29T04:00:00Z",
      body: "## Standards: CHANGES REQUESTED\nOne.\n\n## Spec: PASS\nDone.\n",
    };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { pulls: PULLS, comments: [...COMMENTS, changes] }),
    });

    expect(
      marketplace(measurements)?.day.mergeStep.waits.map(({ pr }) => pr.split("/").pop()),
    ).toEqual(["7", "5"]);
  });

  describe("reads Inspector's decision from its comment's first line", () => {
    it("after blank lines, plain, with nothing after it", () => {
      expect(decidedOn6("\n\nInspector: merge")).toBe("merge");
    });

    it("with the commit and more after it, which it leaves off", () => {
      expect(decidedOn6("Inspector: merged at `53fd704`. Owner approved.")).toBe("merged");
    });

    it("and not from a comment that only names Inspector", () => {
      expect(decidedOn6("Over to Inspector: merge when CI passes.\n\n— Claude Code")).toBe(
        undefined,
      );
    });
  });

  it("lists and flags a verdict that passed with CI running on a commit whose CI then failed", () => {
    // Made up: no real verdict says RUNNING yet. PR #7's passing verdict, as
    // the review workflow writes it since #95, on 9a07b96: its real
    // check-runs show `check` failed.
    const running: Comment = {
      ...recorded(PR_7_VERDICT),
      body: recorded(PR_7_VERDICT).body.replace(
        "\n---\n",
        `\n## CI: RUNNING\nCI was still running on \`9a07b96\`, the commit this review read, when the review finished: [CI](https://github.com/${MARKETPLACE}/actions/runs/46193241965). Its result decides the merge.\n\n---\n`,
      ),
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        pulls: PULLS,
        comments: COMMENTS.map((comment) =>
          comment.html_url === running.html_url ? running : comment,
        ),
        checkRuns: CHECK_RUNS,
      }),
    });

    const redCi = {
      pr: `https://github.com/${MARKETPLACE}/pull/7`,
      verdict: running.html_url,
      sha: "9a07b96",
      // The verdict's time: its `check` had already failed, at 21:47:48.
      at: "2026-11-28T21:51:53Z",
      checks: [`https://github.com/${MARKETPLACE}/actions/runs/46193241965/job/141128582744`],
    };
    expect(marketplace(measurements)?.day.mergeStep.redCi).toEqual([redCi]);
    expect(measurements.total.week.mergeStep.redCi).toEqual([redCi]);
    expect(measurements.flags).toContainEqual({
      flag: "Passing verdict on red CI",
      text: `A review passed ${MARKETPLACE}#7 with CI running on \`9a07b96\`, and CI then failed.`,
      links: [running.html_url, ...redCi.checks],
    });
  });

  it("lists and flags a red CI in the 24 hours CI went red, however old the verdict", () => {
    // Made up: PR #7's passing verdict of Saturday 28 Nov with CI running on
    // 9a07b96, and its `check` failing only on Monday 30 Nov at 12:00 SAST,
    // in the next week.
    const running: Comment = {
      ...recorded(PR_7_VERDICT),
      body: recorded(PR_7_VERDICT).body.replace(
        "\n---\n",
        `\n## CI: RUNNING\nCI was still running on \`9a07b96\`, the commit this review read, when the review finished: [CI](https://github.com/${MARKETPLACE}/actions/runs/46193241965). Its result decides the merge.\n\n---\n`,
      ),
    };
    const lateRed = CHECK_RUNS.map((check) =>
      check.conclusion === "failure" ? { ...check, completed_at: "2026-11-30T10:00:00Z" } : check,
    );
    const at = (now: string) =>
      measureAt(now, {
        marketplace: repo(MARKETPLACE, {
          pulls: PULLS,
          comments: COMMENTS.map((comment) =>
            comment.html_url === running.html_url ? running : comment,
          ),
          checkRuns: lateRed,
        }),
      });
    const RED = "Passing verdict on red CI";

    // Saturday's 24 hours, when the verdict passed, and Sunday's.
    expect(at(SUNDAY_MORNING).total.day.mergeStep.redCi).toEqual([]);
    expect(flagged(at(MONDAY_MORNING), RED)).toEqual([]);
    // Monday's, when CI went red, in the week it went red.
    const tuesday = at("2026-12-01T03:30:00Z");
    expect(tuesday.total.day.mergeStep.redCi.map(({ verdict }) => verdict)).toEqual([
      running.html_url,
    ]);
    expect(tuesday.total.week.mergeStep.redCi).toHaveLength(1);
    expect(flagged(tuesday, RED)).toHaveLength(1);
    // And never again.
    expect(flagged(at("2026-12-02T03:30:00Z"), RED)).toEqual([]);
  });

  it("doesn't judge a passing verdict from before the CI section", () => {
    // Saturday's four passing verdicts have no CI section: #7's was on
    // 9a07b96, whose `check` failed (the real case #95 came from).
    const measurements = measureAt(SUNDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.day.mergeStep.redCi).toEqual([]);
    expect(marketplace(measurements)?.day.mergeStep.notJudged).toBe(4);
    expect(flagged(measurements, "Passing verdict on red CI")).toEqual([]);
  });

  it("doesn't list a verdict that passed with CI passed", () => {
    // PR #12's verdict said CI passed on 269403a. #8's and #9's, that
    // morning, came before #95 reached the review.
    const measurements = measureAt(MONDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(marketplace(measurements)?.day.mergeStep.redCi).toEqual([]);
    expect(marketplace(measurements)?.day.mergeStep.notJudged).toBe(2);
  });

  it("doesn't list a verdict that passed with CI running when CI then passed", () => {
    // Made up: PR #12's verdict as if CI was still running on 269403a,
    // whose real check-runs then passed.
    const running: Comment = {
      ...recorded(PR_12_VERDICT),
      body: recorded(PR_12_VERDICT).body.replace(
        /## CI: PASSED\n.*\n/,
        `## CI: RUNNING\nCI was still running on \`269403a\`, the commit this review read, when the review finished: [CI](https://github.com/${MARKETPLACE}/actions/runs/46277119608). Its result decides the merge.\n`,
      ),
    };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        pulls: PULLS,
        comments: COMMENTS.map((comment) =>
          comment.html_url === running.html_url ? running : comment,
        ),
        checkRuns: CHECK_RUNS,
      }),
    });

    expect(marketplace(measurements)?.day.mergeStep.redCi).toEqual([]);
    expect(marketplace(measurements)?.day.mergeStep.notJudged).toBe(2);
  });

  it("doesn't list a verdict that passed with CI running when CI then passed", () => {
    // Made up: PR #12's verdict as if CI was still running on 269403a,
    // whose real check-runs then passed.
    const running: Comment = {
      ...recorded("7257962634"),
      body: recorded("7257962634").body.replace(
        "## CI: PASSED\nCI passed on `269403a`, the commit this review read.",
        `## CI: RUNNING\nCI was still running on \`269403a\`, the commit this review read, when the review finished: [CI](https://github.com/${MARKETPLACE}/actions/runs/46277119608). Its result decides the merge.`,
      ),
    };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        pulls: PULLS,
        comments: COMMENTS.map((comment) =>
          comment.html_url === running.html_url ? running : comment,
        ),
        checkRuns: CHECK_RUNS,
      }),
    });

    expect(running.body).toContain("## CI: RUNNING");
    expect(marketplace(measurements)?.day.mergeStep.redCi).toEqual([]);
  });

  describe("a passed PR Inspector hasn't acted on", () => {
    // Made up: PR #12 as if it were still open. Its verdict passed it at
    // 17:16 SAST on Sunday 29 Nov, and Inspector's next run was due at
    // 21:45, before the 22:00 slot.
    const open = PULLS.map((pull) =>
      pull.number === 12 ? { ...pull, merged_at: null, closed_at: null } : pull,
    );
    const waiting = (comments: Comment[]) =>
      repo(MARKETPLACE, { pulls: open, comments, checkRuns: CHECK_RUNS });
    const WAITING = {
      flag: "Passed PR waiting for Inspector",
      text: `${MARKETPLACE}#12 passed review and still waits for Inspector after its run due at Sun 29 Nov 21:45.`,
      links: [
        `https://github.com/${MARKETPLACE}/pull/12`,
        `https://github.com/${MARKETPLACE}/pull/12#issuecomment-7257962634`,
      ],
    };

    it("is flagged once Inspector's next run has come due", () => {
      const measurements = measureAt(MONDAY_MORNING, { marketplace: waiting(COMMENTS) });

      expect(flagged(measurements, WAITING.flag)).toEqual([WAITING]);
    });

    it("is flagged every day it waits, however long before the week it passed", () => {
      // Wednesday 9 Dec, 05:30 SAST: ten days on, in the week after next.
      expect(
        flagged(
          measureAt("2026-12-09T03:30:00Z", { marketplace: waiting(COMMENTS) }),
          WAITING.flag,
        ),
      ).toEqual([WAITING]);
    });

    it("is flagged when Inspector decided only before the verdict, whatever came after it", () => {
      // Made up: a decision on PR #12 before its verdict, and Claude Code's
      // comment after it.
      const earlier: Comment = {
        ...recorded("7250828265"),
        html_url: `https://github.com/${MARKETPLACE}/pull/12#issuecomment-7250000000`,
        created_at: "2026-11-29T15:00:00Z",
        body: "**Inspector: send back at `269403af132ff4950ead68dcfc8029db77af3d98`**\n\n— Inspector (Marketplace Team)",
      };
      const later: Comment = {
        ...recorded("7253376654"),
        html_url: `https://github.com/${MARKETPLACE}/pull/12#issuecomment-7260000002`,
        created_at: "2026-11-29T16:00:00Z",
      };
      const measurements = measureAt(MONDAY_MORNING, {
        marketplace: waiting([...COMMENTS, earlier, later]),
      });

      expect(flagged(measurements, WAITING.flag)).toEqual([WAITING]);
    });

    it("counts only Inspector's runs, not another bot's", () => {
      // Made up: PR #12's verdict at 12:31 SAST, measured at 16:30. Lead
      // and the Designer were due at 13:00; Inspector not until 16:45.
      const verdict: Comment = { ...recorded("7257962634"), created_at: "2026-11-29T10:31:00Z" };
      const measurements = measureAt("2026-11-29T14:30:00Z", {
        marketplace: waiting(
          COMMENTS.map((comment) => (comment.html_url === verdict.html_url ? verdict : comment)),
        ),
      });

      expect(flagged(measurements, WAITING.flag)).toEqual([]);
    });

    it("isn't flagged before Inspector's next run is due", () => {
      // 21:30 SAST on Sunday.
      const measurements = measureAt("2026-11-29T19:30:00Z", { marketplace: waiting(COMMENTS) });

      expect(flagged(measurements, WAITING.flag)).toEqual([]);
    });

    it("isn't flagged once Inspector has decided at that run", () => {
      // Made up: Inspector's decision at 21:50 SAST.
      const decision: Comment = {
        ...recorded("7250828265"),
        html_url: `https://github.com/${MARKETPLACE}/pull/12#issuecomment-7260000000`,
        created_at: "2026-11-29T19:50:00Z",
        body: "**Inspector: merge at `2d6348c184d38689989cd9773e3a64538be8e613`**\n\n— Inspector (Marketplace Team)",
      };
      const measurements = measureAt(MONDAY_MORNING, {
        marketplace: waiting([...COMMENTS, decision]),
      });

      expect(flagged(measurements, WAITING.flag)).toEqual([]);
    });

    it("isn't flagged once merged, or when its last verdict asked for changes", () => {
      const changes: Comment = {
        ...recorded("7257962634"),
        html_url: `https://github.com/${MARKETPLACE}/pull/12#issuecomment-7260000001`,
        created_at: "2026-11-29T15:30:00Z",
        body: "## Standards: CHANGES REQUESTED\nOne.\n\n## Spec: PASS\nDone.\n",
      };

      expect(
        flagged(measureAt(MONDAY_MORNING, { marketplace: MARKETPLACE_DATA }), WAITING.flag),
      ).toEqual([]);
      expect(
        flagged(
          measureAt(MONDAY_MORNING, { marketplace: waiting([...COMMENTS, changes]) }),
          WAITING.flag,
        ),
      ).toEqual([]);
    });
  });

  it("sets last week's merge step against the week before on Monday", () => {
    // Last week, 23 to 29 Nov: ten merges; four waits for Inspector, the
    // longest #5's 430 minutes; seven passing verdicts, six of them from
    // before #95. Nothing is recorded from the week before.
    const measurements = measureAt(MONDAY_MORNING, { marketplace: MARKETPLACE_DATA });

    expect(
      measurements.comparison?.measures.filter(({ family }) => family === "Merge step"),
    ).toEqual([
      { family: "Merge step", measure: "PRs merged", weekBefore: 0, lastWeek: 10 },
      { family: "Merge step", measure: "Waits for Inspector", weekBefore: 0, lastWeek: 4 },
      {
        family: "Merge step",
        measure: "Longest wait for Inspector (min)",
        weekBefore: 0,
        lastWeek: 430,
      },
      { family: "Merge step", measure: "Passing verdicts on red CI", weekBefore: 0, lastWeek: 0 },
      { family: "Merge step", measure: "Passing verdicts not judged", weekBefore: 0, lastWeek: 6 },
    ]);
  });
});
