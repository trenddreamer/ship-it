import * as fs from "node:fs";
import type { IssueComment } from "./steering-comments.ts";
import { type Ticket, ticketSpec } from "./ticket-spec.ts";

// Usage: write-ticket-spec.ts <home-repo> <slug>[bot] <ticket.json> <comments.json>
//
// Prints the page of a Ticket the agent reads (ticket-spec.ts, where the
// rules and their tests are). <ticket.json> is `gh issue view --json
// number,title,body`; <comments.json> is the Ticket's comments as GitHub's
// REST API returns them. The workflow fetches both, with its token, and runs
// this without one. The login is the Factory App's `<slug>[bot]`: without it
// explore's findings would be dropped, so a missing login is an error.
const [homeRepo, factoryBot, ticketFile, commentsFile] = process.argv.slice(2);
if (!homeRepo || !factoryBot?.endsWith("[bot]") || !ticketFile || !commentsFile) {
  console.error(
    "Usage: write-ticket-spec.ts <home-repo> <slug>[bot] <ticket.json> <comments.json>",
  );
  process.exit(1);
}

const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, "utf8"));

process.stdout.write(
  ticketSpec({
    homeRepo,
    factoryBot,
    ticket: read(ticketFile) as Ticket,
    comments: read(commentsFile) as IssueComment[],
  }),
);
