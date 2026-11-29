// The candidates for judgement (spec #118, #125): what Chief, or an audit,
// must judge, collected with links so nobody hunts for them. They are listed,
// never judged: whether a send-back was a round, or a comment a correction,
// is for Chief to say.
import { leftFindings } from "../../.sandcastle/agent-workflows/review/left-findings.ts";
import { verdictOutcome, wantedRules } from "../../.sandcastle/agent-workflows/review/verdict.ts";
import { STATUS_MARKER } from "../../.sandcastle/agent-workflows/shared/status-comment.ts";
import { implementBranch } from "../../.sandcastle/agent-workflows/implement/branch.ts";
import type { Comment, Data, Pull } from "../data.ts";
import type { Context } from "../family.ts";
import { type Period, within } from "../periods.ts";
import { inspectorDecision, signature } from "../team-comments.ts";

// One candidate: what it is, where (`<repo>#<n>` for an issue or a PR,
// `<repo>@<sha>` for a commit), and the link to judge it by.
export type Candidate = { where: string; text: string; url: string; at: string };

export type Candidates = {
  // Each send-back, by its Ticket in the Home repo: Inspector's send-back
  // comments, and the Factory's pull requests closed unmerged.
  rounds: { ticket: string | null; candidates: Candidate[] }[];
  // Each finding a verdict left: a review that may go against a Decision.
  leftFindings: Candidate[];
  // Each rule a verdict wanted and could not find, with the PR it is on.
  wantedRules: Candidate[];
  // What may be the Owner correcting the Team: his unsigned comments,
  // comments signed `— Claude Code`, merges with no Inspector comment, and
  // commits to docs/team/.
  ownerCorrections: Candidate[];
};

// `<repo>#<n>` from an issue's or a pull request's comment link.
const COMMENT_LINK = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)#/;
const whereOf = (comment: Comment): string => {
  const [, repo, number] = COMMENT_LINK.exec(comment.html_url) ?? [];
  return `${repo}#${number}`;
};

const commentCandidate = (comment: Comment, text: string): Candidate => ({
  where: whereOf(comment),
  text,
  url: comment.html_url,
  at: comment.created_at,
});

// Before 28 Nov 2026 the Factory posted from the Owner's account too. Its
// status comments and its verdicts are told by their own formats. (Its
// explore findings and no-verdict notes from then are not, and still show.)
const factorys = (comment: Comment): boolean =>
  comment.body.includes(STATUS_MARKER) || verdictOutcome(comment.body) !== "none";

// The Owner's unsigned comments (docs/team/README.md, "Trust").
const unsigned = (comment: Comment, owner: string): boolean =>
  comment.user?.login === owner && signature(comment.body) === undefined && !factorys(comment);

// Inspector inspects only the Enrolled repos' PRs, so a merge there with no
// comment from Inspector on the PR is someone else's.
const uninspectedMerges = ({ home, repos }: Data, inspected: Set<string>): Candidate[] =>
  repos
    .filter(({ repo }) => repo !== home)
    .flatMap(({ repo, pulls }) =>
      pulls.flatMap(({ number, html_url, merged_at }) =>
        merged_at && !inspected.has(`${repo}#${number}`)
          ? [
              {
                where: `${repo}#${number}`,
                text: "Merged with no Inspector comment",
                url: html_url,
                at: merged_at,
              },
            ]
          : [],
      ),
    );

// The commits to the Team's charters, which are in the Home repo.
const charterChanges = ({ home, repos }: Data): Candidate[] =>
  repos
    .filter(({ repo }) => repo === home)
    .flatMap(({ repo, charterCommits }) =>
      charterCommits.map(({ sha, html_url, commit }) => ({
        where: `${repo}@${sha.slice(0, 7)}`,
        text: commit.message.split("\n")[0] ?? "",
        url: html_url,
        at: commit.committer.date,
      })),
    );

const ownerCorrections = (data: Data, comments: Comment[]): Candidate[] => {
  const owner = data.home.split("/")[0] ?? "";
  const inspected = new Set(
    comments.filter(({ body }) => signature(body) === "Inspector").map(whereOf),
  );
  return [
    ...comments
      .filter((comment) => unsigned(comment, owner))
      .map((comment) => commentCandidate(comment, "Unsigned comment")),
    ...comments
      .filter(({ body }) => signature(body) === "Claude Code")
      .map((comment) => commentCandidate(comment, "Signed — Claude Code")),
    ...uninspectedMerges(data, inspected),
    ...charterChanges(data),
  ];
};

// Every PR in the data, by `<repo>#<n>`.
const pullsOf = ({ repos }: Data): Map<string, Pull> =>
  new Map(
    repos.flatMap(({ repo, pulls }) => pulls.map((pull) => [`${repo}#${pull.number}`, pull])),
  );

// The Factory's PRs closed unmerged: each was sent back, or given up.
const closedUnmerged = ({ repos }: Data): Candidate[] =>
  repos.flatMap(({ repo, pulls }) =>
    pulls.flatMap(({ number, html_url, head, closed_at, merged_at }) =>
      closed_at && !merged_at && implementBranch(head.ref)
        ? [{ where: `${repo}#${number}`, text: "Closed unmerged", url: html_url, at: closed_at }]
        : [],
    ),
  );

const sentBack = (comment: Comment): boolean =>
  signature(comment.body) === "Inspector" &&
  inspectorDecision(comment.body)?.decision === "send back";

// Each round candidate's Ticket in the Home repo: the issue itself, or the
// Ticket a Factory PR's branch names. Null for a PR the data doesn't hold,
// or one the Factory didn't open.
const ticketOf = (data: Data, pulls: Map<string, Pull>, where: string): string | null => {
  const pull = pulls.get(where);
  if (!pull) return where.startsWith(`${data.home}#`) ? where : null;
  const branch = implementBranch(pull.head.ref);
  return branch ? `${data.home}#${branch.ticket}` : null;
};

// The candidates in the period, oldest first.
const inPeriod = (period: Period, candidates: Candidate[]): Candidate[] =>
  candidates.filter(({ at }) => within(period, at)).toSorted((a, b) => a.at.localeCompare(b.at));

// The round candidates, by Ticket, in the order each Ticket's first came.
const rounds = (data: Data, comments: Comment[], period: Period): Candidates["rounds"] => {
  const pulls = pullsOf(data);
  const byTicket = new Map<string | null, Candidate[]>();
  const all = [
    ...comments
      .filter(sentBack)
      .map((comment) => commentCandidate(comment, "Inspector: send back")),
    ...closedUnmerged(data),
  ];
  for (const candidate of inPeriod(period, all)) {
    const ticket = ticketOf(data, pulls, candidate.where);
    byTicket.set(ticket, [...(byTicket.get(ticket) ?? []), candidate]);
  }
  return [...byTicket].map(([ticket, candidates]) => ({ ticket, candidates }));
};

const AXES = { standards: "Standards", spec: "Spec" } as const;

// Each finding a verdict left, which may be the review going against a
// Decision (review/prompt.md: it leaves a finding that names the Decision).
const leftFindingsOf = (verdicts: Comment[]): Candidate[] =>
  verdicts.flatMap((verdict) =>
    leftFindings(verdict.body).map(({ axis, title, path, line }) =>
      commentCandidate(verdict, `${AXES[axis]}: ${title}, at \`${path}:${line}\``),
    ),
  );

export const candidates = ({ data, periods }: Context): Candidates => {
  const comments = data.repos.flatMap((repo) => repo.comments);
  const verdicts = comments.filter(({ body }) => verdictOutcome(body) !== "none");
  return {
    rounds: rounds(data, comments, periods.candidates),
    leftFindings: inPeriod(periods.candidates, leftFindingsOf(verdicts)),
    wantedRules: inPeriod(
      periods.candidates,
      verdicts.flatMap((verdict) =>
        wantedRules(verdict.body).map((rule) => commentCandidate(verdict, rule)),
      ),
    ),
    ownerCorrections: inPeriod(periods.candidates, ownerCorrections(data, comments)),
  };
};
