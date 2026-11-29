import { describe, expect, it } from "vitest";
import { implementBranch } from "./branch.ts";

describe("implementBranch", () => {
  it("reads the Ticket and the implement run from the branch an implement run pushes", () => {
    expect(implementBranch("agent/issue-84-46191827641")).toEqual({
      ticket: 84,
      run: 46191827641,
    });
  });

  it("reads the same from the branch a review's rejected push goes to", () => {
    // factory-review.yml adds its own run id to the pull request's branch.
    expect(implementBranch("agent/issue-84-46191827641-46193277519")).toEqual({
      ticket: 84,
      run: 46191827641,
    });
  });

  it.each([
    ["a spec chain's build", "agent/spec-19-ticket-21-45431234567"],
    ["a branch of the Owner's", "design/first-design-md"],
    ["a name with no run", "agent/issue-84"],
    ["a name inside another", "x/agent/issue-84-46191827641"],
    ["a name with more after it", "agent/issue-84-46191827641-fix"],
  ])("reads nothing from %s", (_, ref) => {
    expect(implementBranch(ref)).toBeUndefined();
  });
});
