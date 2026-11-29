import { describe, expect, it } from "vitest";
import { factoryBranch } from "./factory-branch.ts";

describe("factoryBranch", () => {
  it("reads the Ticket and the implement run from an implement run's branch", () => {
    // Recorded: trenddreamer/ship-it-marketplace PR #12, for Ticket #113.
    expect(factoryBranch("agent/issue-113-46276618726")).toEqual({
      ticket: 113,
      run: 46276618726,
    });
  });

  it("reads the implement run, not the review's, from review's fallback branch", () => {
    expect(factoryBranch("agent/issue-84-46191827641-46193277519")).toEqual({
      ticket: 84,
      run: 46191827641,
    });
  });

  it.each([
    ["a Team branch", "design/first-design-md"],
    ["a spec chain's branch", "agent/spec-25-ticket-26-45990000000"],
    ["a branch with more before it", "fix/agent/issue-84-46191827641"],
    ["a branch with no run", "agent/issue-84"],
    ["a branch with words after the Ticket", "agent/issue-84-retry"],
    ["a branch with words after the run", "agent/issue-84-46191827641x"],
  ])("finds no Ticket in %s", (_, ref) => {
    expect(factoryBranch(ref)).toBeUndefined();
  });
});
