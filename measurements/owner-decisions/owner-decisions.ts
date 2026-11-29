// The Owner's decisions (spec #118, #122): the Tickets the Team sent him,
// with an **Owner:** question, and how long each question waited. A wait
// ends at the first of: his own unsigned comment, a role's **Decisions**,
// or `needs-a-human` coming off, which stands in for an answer he gave in
// chat. A question on a PR with no Ticket (a `DESIGN.md` PR) counts in the
// PR's repo.
import type { Comment, IssueEvent } from "../data.ts";
import type { Context, Family, Flag, Scope } from "../family.ts";
import { within } from "../periods.ts";
import { decisions, ownerQuestion, signature } from "../team-comments.ts";
import { THRESHOLDS } from "../thresholds.ts";
import { renderOwnerDecisions } from "./render.ts";

// `question` links the **Owner:** comment. `hours`: how long it waited,
// until it was answered or, unanswered, until the Measurements were worked
// out.
export type Question = { question: string; asked: string; answered?: string; hours: number };

export type OwnerDecisions = {
  // The Tickets, or PRs, a question was asked on in the period.
  sent: string[];
  // The questions answered in the period.
  answered: Question[];
  // The questions unanswered now. Like the ready queue, the same in every
  // period.
  waiting: Question[];
};

const HOUR = 60 * 60 * 1000;

// The issue or PR a comment is on: its link, less the comment's anchor.
const onIssue = (comment: Comment): string => comment.html_url.split("#")[0]!;

// Comments that answer an **Owner:** question.
const answers = (comment: Comment): boolean =>
  (comment.author_association === "OWNER" && signature(comment.body) === undefined) ||
  (decisions(comment.body) && ![undefined, "Claude Code"].includes(signature(comment.body)));

// When the question was answered on its Ticket, if it has been.
const answeredAt = (
  question: Comment,
  comments: Comment[],
  events: IssueEvent[],
): string | undefined =>
  [
    ...comments
      .filter((comment) => onIssue(comment) === onIssue(question) && answers(comment))
      .map(({ created_at }) => created_at),
    ...events
      .filter(
        (event) =>
          event.issue.html_url === onIssue(question) &&
          event.event === "unlabeled" &&
          event.label?.name === "needs-a-human",
      )
      .map(({ created_at }) => created_at),
  ]
    .filter((time) => time > question.created_at)
    .toSorted()[0];

const hours = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / (HOUR / 10)) / 10;

const questions = (context: Context, repos: readonly string[]): Question[] =>
  context.data.repos
    .filter(({ repo }) => repos.includes(repo))
    .flatMap(({ comments, events }) =>
      comments
        .filter((comment) => ownerQuestion(comment.body))
        .map((comment) => {
          const answered = answeredAt(comment, comments, events);
          const asked = comment.created_at;
          return answered
            ? { question: comment.html_url, asked, answered, hours: hours(asked, answered) }
            : { question: comment.html_url, asked, hours: hours(asked, context.now.toISOString()) };
        }),
    );

const count = ({ context, repos, period }: Scope): OwnerDecisions => {
  const all = questions(context, repos);
  return {
    sent: [
      ...new Set(
        all
          .filter(({ asked }) => within(period, asked))
          .map(({ question }) => question.split("#")[0]!),
      ),
    ],
    answered: all.filter(({ answered }) => answered !== undefined && within(period, answered)),
    waiting: all.filter(({ answered }) => answered === undefined),
  };
};

// Each count over a period, as a number, with the longest wait among the
// decisions made. The questions waiting now are left out: they are the same
// for any two weeks set side by side.
const numbers = ({ sent, answered }: OwnerDecisions): Record<string, number> => ({
  "Tickets sent to the Owner": sent.length,
  "Decisions made": answered.length,
  "Longest wait for a decision, in hours": Math.max(
    0,
    ...answered.map(({ hours: waited }) => waited),
  ),
});

// Each question unanswered for more than THRESHOLDS.ownerQuestionHours.
const flags = ({ day }: { day: OwnerDecisions }): Flag[] =>
  day.waiting
    .filter(({ hours: waited }) => waited > THRESHOLDS.ownerQuestionHours)
    .map(({ question, hours: waited }) => ({
      flag: "Owner question waiting",
      text: `An **Owner:** question has waited ${waited} hours.`,
      links: [question],
    }));

export const ownerDecisions: Family<OwnerDecisions> = {
  title: "The Owner's decisions",
  count,
  numbers,
  render: renderOwnerDecisions,
  flags,
};
