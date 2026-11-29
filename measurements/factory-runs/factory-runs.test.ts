import { describe, expect, it } from "vitest";
import type { Comment, Run } from "../data.ts";
import { HOME, MARKETPLACE, fixture, flagged, measureAt, repo } from "../test-data.ts";

// A real run with its jobs, recorded from GitHub.
const recorded = (name: string): Run => fixture<Run>(`factory-runs/fixtures/${name}.json`);

// The same run, made up as if it had started at another time.
const movedTo = (name: string, created_at: string): Run => ({ ...recorded(name), created_at });

// The Factory's status comments on the Tickets in the Home repo for the
// Marketplace's failed runs of 28 Nov 2026.
const STATUS_COMMENTS = fixture<Comment[]>("factory-runs/fixtures/status-comments.json");

// Monday 30 Nov 2026, 05:30 SAST: the 24 hours are Sunday 29 Nov's.
const MONDAY_MORNING = "2026-11-30T03:30:00Z";
// Sunday 29 Nov 2026, 05:30 SAST: the 24 hours are Saturday 28 Nov's, and
// the week so far runs from Monday 23 Nov.
const SUNDAY_MORNING = "2026-11-29T03:30:00Z";

const NO_RUNS = { runs: 0, failed: 0, minutes: 0 };

// Saturday 28 Nov in the Marketplace: two explore runs failed at the same
// step six minutes apart, three reviews at another, an implement at a third,
// and an explore failed before any step ran (the account's billing).
const SATURDAY = repo(MARKETPLACE, {
  runs: [
    recorded("ship-it-marketplace-46140287188"),
    recorded("ship-it-marketplace-46147395933"),
    recorded("ship-it-marketplace-46147931532"),
    recorded("ship-it-marketplace-46153931753"),
    recorded("ship-it-marketplace-46171822355"),
    recorded("ship-it-marketplace-46172722632"),
    recorded("ship-it-marketplace-46172808321"),
  ],
});

const marketplace = (measurements: ReturnType<typeof measureAt>) =>
  measurements.repos.find((section) => section.repo === MARKETPLACE);

describe("Factory runs", () => {
  it("counts a review run by its jobs, and its minutes from its jobs' start and end", () => {
    // review / review ran 15:13:08 to 15:16:55; three placeholder jobs skipped.
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [recorded("ship-it-marketplace-46277152949")] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds).toEqual({
      explore: NO_RUNS,
      implement: NO_RUNS,
      review: { runs: 1, failed: 0, minutes: 3.8 },
    });
  });

  it("adds up the minutes of every job of an explore run", () => {
    // explore / explore 15:03:32 to 15:06:44, explore / apply 15:06:46 to 15:07:14.
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [recorded("ship-it-marketplace-46276224336")] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds.explore).toEqual({
      runs: 1,
      failed: 0,
      minutes: 3.7,
    });
  });

  it("counts the Home repo's runs from before the Factory moved out by their bare job names", () => {
    // Friday 27 Nov: explore, apply and finish, 126 seconds in all.
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { runs: [recorded("ship-it-45993173416")] }),
    });

    expect(measurements.repos[0]?.week.factoryRuns.kinds.explore).toEqual({
      runs: 1,
      failed: 0,
      minutes: 2.1,
    });
    expect(measurements.repos[0]?.day.factoryRuns.kinds.explore).toEqual(NO_RUNS);
  });

  it("counts every workflow's minutes, but only the Factory's runs by kind", () => {
    // Sunday 29 Nov: the Home repo routed a Ticket (18 seconds of jobs) and
    // skipped a route run; the Marketplace ran a review (3 m 47 s).
    const measurements = measureAt(MONDAY_MORNING, {
      home: repo(HOME, {
        runs: [recorded("ship-it-46277118945"), recorded("ship-it-46284760395")],
      }),
      marketplace: repo(MARKETPLACE, { runs: [recorded("ship-it-marketplace-46277152949")] }),
    });

    const home = measurements.repos[0]?.day.factoryRuns;
    expect(home?.kinds).toEqual({ explore: NO_RUNS, implement: NO_RUNS, review: NO_RUNS });
    expect(home?.minutes).toBe(0.3);
    expect(marketplace(measurements)?.day.factoryRuns.minutes).toBe(3.8);
    expect(measurements.total.day.factoryRuns.minutes).toBe(4.1);
  });

  it("counts a run in the 24 hours it was created in, up to and not including 05:00", () => {
    // The review of Sunday 15:13Z, moved to 05:00 SAST and to a second before.
    const review = "ship-it-marketplace-46277152949";
    const measurements = measureAt("2026-11-30T03:00:00Z", {
      marketplace: repo(MARKETPLACE, {
        runs: [
          movedTo(review, "2026-11-29T03:00:00Z"),
          movedTo(review, "2026-11-30T02:59:59Z"),
          movedTo(review, "2026-11-30T03:00:00Z"),
        ],
      }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds.review.runs).toBe(2);
  });

  it("counts failed runs by kind, from each run's conclusion", () => {
    const measurements = measureAt(SUNDAY_MORNING, { marketplace: SATURDAY });

    expect(marketplace(measurements)?.day.factoryRuns.kinds).toEqual({
      explore: { runs: 3, failed: 3, minutes: 6.6 },
      implement: { runs: 1, failed: 1, minutes: 17.9 },
      review: { runs: 3, failed: 3, minutes: 22.2 },
    });
  });

  it("names each failure's cause by the steps that failed, and the jobs that failed with no step", () => {
    const measurements = measureAt(SUNDAY_MORNING, { marketplace: SATURDAY });

    expect(
      marketplace(measurements)?.day.factoryRuns.failures.map(({ cause, runs }) => [
        cause,
        runs.map(({ run }) => run.split("/").pop()),
      ]),
    ).toEqual([
      ["review / review › Review the pull request", ["46153931753", "46172722632", "46172808321"]],
      ["explore / apply › Check the plan", ["46147395933", "46147931532"]],
      ["explore / explore, explore / apply", ["46140287188"]],
      ["implement / implement › Build the ticket", ["46171822355"]],
    ]);
  });

  it("links each failed run to the Factory's comment on its Ticket", () => {
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { comments: STATUS_COMMENTS }),
      marketplace: SATURDAY,
    });

    const implement = marketplace(measurements)?.day.factoryRuns.failures.find(({ cause }) =>
      cause.startsWith("implement"),
    );
    expect(implement?.runs).toEqual([
      {
        repo: MARKETPLACE,
        kind: "implement",
        run: "https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46171822355",
        at: "2026-11-28T17:41:28Z",
        comment: "https://github.com/trenddreamer/ship-it/issues/84#issuecomment-7243441746",
      },
    ]);
    // The billing failure stopped the run before it could comment.
    const billing = marketplace(measurements)?.day.factoryRuns.failures.at(2)?.runs[0];
    expect(billing?.comment).toBeUndefined();
  });

  it("takes the cause from the Factory's comment when Claude's usage limit stopped the run", () => {
    // Made up: no run had been stopped by the limit since #96 began quoting
    // it. The comment is the implement workflow's, on the real failed run.
    const limited: Comment = {
      ...STATUS_COMMENTS.find(({ body }) => body.includes("46171822355"))!,
      body:
        "Implementer run **failure** — [logs](https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46171822355). " +
        "Claude's usage limit stopped it: \"You've hit your 5-hour limit · resets 9:10pm (UTC)\". Labelled `agent:limit`. <!-- factory:status -->",
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { comments: [limited] }),
      marketplace: SATURDAY,
    });

    expect(marketplace(measurements)?.day.factoryRuns.failures.map(({ cause }) => cause)).toContain(
      "Claude's usage limit",
    );
  });

  it("isn't misled by a comment that only quotes a run without the Factory's status mark", () => {
    const quoted: Comment = {
      ...STATUS_COMMENTS[0]!,
      body: "You've hit your 5-hour limit, see https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147395933",
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { comments: [quoted] }),
      marketplace: SATURDAY,
    });

    const explore = marketplace(measurements)?.day.factoryRuns.failures.find(({ runs }) =>
      runs.some(({ run }) => run.endsWith("46147395933")),
    );
    expect(explore?.cause).toBe("explore / apply › Check the plan");
    expect(explore?.runs[0]?.comment).toBeUndefined();
  });

  it("counts a re-run's minutes for every attempt, and its failure by its last attempt", () => {
    // Made up: GitHub has no re-run on record yet. The failed review of
    // 17:52Z, re-run at 19:00Z and passing that time.
    const failed = recorded("ship-it-marketplace-46172808321");
    const rerun: Run = {
      ...failed,
      conclusion: "success",
      run_attempt: 2,
      jobs: [
        ...failed.jobs,
        ...failed.jobs.map((job) =>
          job.conclusion === "skipped"
            ? { ...job, run_attempt: 2 }
            : {
                ...job,
                run_attempt: 2,
                conclusion: "success",
                started_at: "2026-11-28T19:00:00Z",
                completed_at: "2026-11-28T19:03:00Z",
                steps: job.steps.map((step) => ({ ...step, conclusion: "success" })),
              },
        ),
      ],
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [rerun] }),
    });

    // 2 m 17 s, then 3 m.
    expect(marketplace(measurements)?.day.factoryRuns.kinds.review).toEqual({
      runs: 1,
      failed: 0,
      minutes: 5.3,
    });
    expect(marketplace(measurements)?.day.factoryRuns.failures).toEqual([]);
  });

  it("names a failure by its last attempt's steps", () => {
    // Made up, as above: the review failed at another step on its re-run.
    const failed = recorded("ship-it-marketplace-46172808321");
    const rerun: Run = {
      ...failed,
      run_attempt: 2,
      jobs: [
        ...failed.jobs,
        {
          ...failed.jobs[0]!,
          run_attempt: 2,
          steps: [
            {
              name: "Post the verdict on the pull request",
              status: "completed",
              conclusion: "failure",
            },
          ],
        },
      ],
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [rerun] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.failures.map(({ cause }) => cause)).toEqual([
      "review / review › Post the verdict on the pull request",
    ]);
  });

  it("counts a run that timed out as failed, by the run, as its jobs show as cancelled", () => {
    // Made up: no Factory run has timed out yet. The review of 17:51Z.
    const review = recorded("ship-it-marketplace-46172722632");
    const timedOut: Run = {
      ...review,
      conclusion: "timed_out",
      jobs: review.jobs.map((job) =>
        job.conclusion === "failure" ? { ...job, conclusion: "cancelled", steps: [] } : job,
      ),
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [timedOut] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds.review.failed).toBe(1);
    expect(marketplace(measurements)?.day.factoryRuns.failures[0]?.cause).toBe(
      "Factory: timed_out",
    );
  });

  it("doesn't count a cancelled run as failed", () => {
    // Made up: the review of 17:51Z, cancelled.
    const cancelled: Run = {
      ...recorded("ship-it-marketplace-46172722632"),
      conclusion: "cancelled",
    };
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [cancelled] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds.review).toMatchObject({
      runs: 1,
      failed: 0,
    });
    expect(marketplace(measurements)?.day.factoryRuns.failures).toEqual([]);
  });

  it("takes a run's kind from the job that ran, whichever job GitHub lists first", () => {
    // The review of Sunday 15:13Z, its skipped `explore` placeholder listed first.
    const review = recorded("ship-it-marketplace-46277152949");
    const reordered: Run = { ...review, jobs: review.jobs.toReversed() };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [reordered] }),
    });

    expect(reordered.jobs[0]).toMatchObject({ name: "implement-spec", conclusion: "skipped" });
    expect(marketplace(measurements)?.day.factoryRuns.kinds.review.runs).toBe(1);
  });

  it("counts a run still going, with no minutes for its job until it ends", () => {
    // The review of Sunday 15:13Z, as it was while its review job ran.
    const review = recorded("ship-it-marketplace-46277152949");
    const running: Run = {
      ...review,
      status: "in_progress",
      conclusion: null,
      jobs: review.jobs.map((job) =>
        job.name === "review / review"
          ? { ...job, status: "in_progress", conclusion: null, completed_at: null }
          : job,
      ),
    };
    const measurements = measureAt(MONDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [running] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.kinds.review).toEqual({
      runs: 1,
      failed: 0,
      minutes: 0,
    });
  });

  it("doesn't count a failed CI run as a Factory failure", () => {
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [recorded("ship-it-marketplace-46193734877")] }),
    });

    expect(marketplace(measurements)?.day.factoryRuns.failures).toEqual([]);
    expect(marketplace(measurements)?.day.factoryRuns.minutes).toBe(1.5);
  });

  it("adds every repo's runs into the total", () => {
    // Saturday 28 Nov in the Home repo: the old Factory's review failed at posting its verdict.
    const measurements = measureAt(SUNDAY_MORNING, {
      home: repo(HOME, { runs: [recorded("ship-it-46133485978")] }),
      marketplace: SATURDAY,
    });

    expect(measurements.total.day.factoryRuns.kinds.review).toEqual({
      runs: 4,
      failed: 4,
      minutes: 33.2,
    });
    expect(measurements.total.day.factoryRuns.failures.map(({ runs }) => runs[0]?.repo)).toEqual([
      MARKETPLACE,
      MARKETPLACE,
      HOME,
      MARKETPLACE,
      MARKETPLACE,
    ]);
  });
});

describe("the Flag for the same failure cause", () => {
  it("is raised by two failures with the same cause in the 24 hours", () => {
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        runs: [
          recorded("ship-it-marketplace-46147395933"),
          recorded("ship-it-marketplace-46147931532"),
        ],
      }),
    });

    expect(flagged(measurements, "Same failure cause")).toEqual([
      {
        flag: "Same failure cause",
        text: "`explore / apply › Check the plan` failed 2 runs in the 24 hours.",
        links: [
          "https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147395933",
          "https://github.com/trenddreamer/ship-it-marketplace/actions/runs/46147931532",
        ],
      },
    ]);
  });

  it("isn't raised by one failure", () => {
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, { runs: [recorded("ship-it-marketplace-46171822355")] }),
    });

    expect(flagged(measurements, "Same failure cause")).toEqual([]);
  });

  it("isn't raised by two failures in the week that aren't both in the 24 hours", () => {
    // The second of Saturday's two, moved to Friday: in the week so far, but
    // not in the 24 hours.
    const friday = movedTo("ship-it-marketplace-46147931532", "2026-11-27T13:06:17Z");
    const measurements = measureAt(SUNDAY_MORNING, {
      marketplace: repo(MARKETPLACE, {
        runs: [recorded("ship-it-marketplace-46147395933"), friday],
      }),
    });

    expect(marketplace(measurements)?.week.factoryRuns.failures[0]?.runs).toHaveLength(2);
    expect(flagged(measurements, "Same failure cause")).toEqual([]);
  });
});
