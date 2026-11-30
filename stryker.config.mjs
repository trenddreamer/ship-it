// Mutation testing for the Factory's scripts: `npm run test:mutation`. It
// mutates the pure rules in .sandcastle/agent-workflows/ that the Factory's
// workflows run, and the Measurements' rules in measurements/, and reruns
// their Vitest tests against each mutant. See docs/agents/mutation-testing.md.

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.config.ts" },
  checkers: ["typescript"],
  // The one tsconfig whose program holds both folders: the Measurements
  // import the scripts' parsers, each with `.ts` on the path.
  tsconfigFile: "measurements/tsconfig.json",
  // The files with tests next to them. Add one here when you give it tests.
  // The CLIs around them (route-tickets.ts, finish-pr-body.ts,
  // fetch-data.ts, ...) only do I/O, and the Sandcastle scripts run an
  // agent; no test exercises either. The Measurements' renderers (render.ts)
  // have light tests only, as the rules are measure's.
  mutate: [
    "measurements/measure.ts",
    "measurements/periods.ts",
    "measurements/comparison.ts",
    "measurements/schedule.ts",
    "measurements/factory-runs/factory-runs.ts",
    "measurements/merge-step/merge-step.ts",
    "measurements/team-work/team-work.ts",
    "measurements/owner-decisions/owner-decisions.ts",
    "measurements/candidates/candidates.ts",
    "measurements/schedule-times.ts",
    "measurements/team-comments.ts",
    "measurements/slots/slots.ts",
    "measurements/team-log/team-log.ts",
    "measurements/sast.ts",
    ".sandcastle/agent-workflows/implement/branch.ts",
    ".sandcastle/agent-workflows/shared/status-comment.ts",
    ".sandcastle/agent-workflows/route/route.ts",
    ".sandcastle/agent-workflows/shared/evidence.ts",
    ".sandcastle/agent-workflows/route/batch.ts",
    ".sandcastle/agent-workflows/implement-spec/survey.ts",
    ".sandcastle/agent-workflows/implement/pr-body.ts",
    ".sandcastle/agent-workflows/review/verdict.ts",
    ".sandcastle/agent-workflows/review/ci-result.ts",
    ".sandcastle/agent-workflows/review/pull-request.ts",
    ".sandcastle/agent-workflows/review/fallback-body.ts",
    ".sandcastle/agent-workflows/review/left-findings.ts",
    ".sandcastle/agent-workflows/shared/steering-comments.ts",
    ".sandcastle/agent-workflows/shared/ticket-spec.ts",
    ".sandcastle/agent-workflows/shared/usage-limit.ts",
  ],
  thresholds: { high: 90, low: 85, break: 85 },
  reporters: ["clear-text", "progress", "html", "json"],
  clearTextReporter: { reportTests: false },
  htmlReporter: { fileName: "reports/mutation/mutation.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  incrementalFile: "reports/mutation/stryker-incremental.json",
  concurrency: 4,
  tempDirName: ".stryker-tmp",
  ignorePatterns: ["/.claude/worktrees"],
  cleanTempDir: true,
};
