// The branch an implement run pushes its pull request from:
// `agent/issue-<ticket>-<run id>` (factory-implement.yml, BRANCH). When
// review can't push its fixes there, it pushes to that name with its own
// run id after it (factory-review.yml). This file reads them.
export type FactoryBranch = { ticket: number; run: number };

const BRANCH = /^agent\/issue-(\d+)-(\d+)(?:-\d+)?$/;

// The Ticket and the implement run a branch names, or undefined for a
// branch the Factory's implement run didn't make.
export const factoryBranch = (ref: string): FactoryBranch | undefined => {
  const match = BRANCH.exec(ref);
  return match ? { ticket: Number(match[1]), run: Number(match[2]) } : undefined;
};
