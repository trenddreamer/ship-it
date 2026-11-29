import { type IssueComment, type SteeringComment, steeringComments } from "./steering-comments.ts";

export type Ticket = { number: number; title: string; body: string };

const commentsSection = (comments: SteeringComment[]): string =>
  comments.length === 0
    ? ""
    : "\n\n## Comments\n" +
      comments
        .map(({ author, createdAt, body }) => `\n### ${author} (${createdAt})\n\n${body}\n`)
        .join("");

// The page of a Ticket the agent reads: its heading, which names the Ticket
// and its Home repo, its body, then the comments that may steer the agent
// (steering-comments.ts), in the order GitHub lists them: oldest first.
// Explore's findings and the Decisions that answer them are among those
// comments, so they are part of the spec.
export const ticketSpec = ({
  homeRepo,
  factoryBot,
  ticket,
  comments,
}: {
  homeRepo: string;
  factoryBot: string;
  ticket: Ticket;
  comments: IssueComment[];
}): string =>
  `# Ticket ${homeRepo}#${ticket.number}: ${ticket.title}\n\n${ticket.body}` +
  commentsSection(steeringComments(comments, factoryBot)) +
  "\n";
