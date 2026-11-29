// Readers of the Marketplace Team's own comment formats (docs/team/README.md).
// No Factory code writes these, so they live here rather than with the
// Factory's parsers.

export type Role = "Scout" | "Lead" | "Designer" | "Chief" | "Inspector";

// Who signed a comment: a Team bot's role, "Claude Code" for the Owner's
// Claude Code session, or undefined for an unsigned comment (the Owner's).
// The signature is the last non-empty line, `— <Role> (Marketplace Team)`
// or `— Claude Code`, after an em dash.
export const signature = (body: string): Role | "Claude Code" | undefined => {
  const last = body.trimEnd().split("\n").at(-1)?.trim() ?? "";
  if (last === "— Claude Code") return "Claude Code";
  return last.match(/^— (Scout|Lead|Designer|Chief|Inspector) \(Marketplace Team\)$/)?.[1] as
    Role | undefined;
};

// The run a bot's note on the Team log is for: its first line, `Run: <run>`,
// named as in docs/team/schedule.yml.
export const runNoted = (body: string): string | undefined =>
  body.split("\n")[0]?.match(/^Run:\s*(.+?)\s*$/)?.[1];

const firstLine = (body: string): string => body.trimStart().split("\n")[0]!;

// A question to the Owner: first line **Owner:**, then the question
// (README, "The Owner decides").
export const ownerQuestion = (body: string): boolean => firstLine(body).startsWith("**Owner:**");

// A role's answer to the questions on a Ticket: a comment headed
// **Decisions** (README, "Who answers a question").
export const decisions = (body: string): boolean => firstLine(body).startsWith("**Decisions**");
