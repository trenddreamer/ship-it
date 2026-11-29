// Readers of the Team's own comment formats (docs/team/README.md). No code
// writes them, the bots do, by their charters; the Measurements read them.
// They are tested through `measure`, by the families that use them.

// Who signed a comment: the role, from `— <Role> (<Team name>)`, or
// "Claude Code", from the Owner's Claude Code session's `— Claude Code`.
// Undefined for an unsigned comment: from `trenddreamer`, the Owner's own
// (README, "Trust"). The signature is the comment's last non-empty line.
export const signature = (body: string): string | undefined => {
  const last = body.trim().split("\n").at(-1)!;
  if (last === "— Claude Code") return "Claude Code";
  return /^— (\w+) \([^()]+\)$/.exec(last)?.[1];
};

const firstLine = (body: string): string => body.trimStart().split("\n")[0]!;

// A question to the Owner: first line **Owner:**, then the question
// (README, "The Owner decides").
export const ownerQuestion = (body: string): boolean => firstLine(body).startsWith("**Owner:**");

// A role's answer to the questions on a Ticket: a comment headed
// **Decisions** (README, "Who answers a question").
export const decisions = (body: string): boolean => firstLine(body).startsWith("**Decisions**");
