// The branch an implement run pushes its work to, and opens its pull
// request from: `agent/issue-<Ticket>-<run id>`, made by
// .github/workflows/factory-implement.yml (its BRANCH). When a review's
// push to it is rejected, factory-review.yml pushes the review's fixes to
// the same name with `-<review run id>` added. This file reads the name back.
export type ImplementBranch = { ticket: number; run: number };

const BRANCH = /^agent\/issue-(\d+)-(\d+)(?:-\d+)?$/;

export const implementBranch = (ref: string): ImplementBranch | undefined => {
  const branch = BRANCH.exec(ref);
  return branch ? { ticket: Number(branch[1]), run: Number(branch[2]) } : undefined;
};
