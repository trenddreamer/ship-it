// The branch an implement run pushes its work to, and opens its pull
// request from: `agent/issue-<Ticket>-<run id>`, made by
// .github/workflows/factory-implement.yml (its BRANCH). When a review's
// push to it is rejected, factory-review.yml pushes the review's fixes to
// the same name with `-<review run id>` added. This file reads the name back.
export type ImplementBranch = { ticket: number; run: number };

const BRANCH = /^agent\/issue-(\d+)-(\d+)(?:-\d+)?$/;

export const implementBranch = (ref: string): ImplementBranch | undefined => {
  const [, ticket, run] = BRANCH.exec(ref) ?? [];
  return ticket && run ? { ticket: Number(ticket), run: Number(run) } : undefined;
};
