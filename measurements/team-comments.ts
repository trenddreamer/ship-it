// Readers of the Marketplace Team's own comment formats (docs/team/README.md).
// No Factory code writes these, so they live here rather than with the
// Factory's parsers.

export type Role = "Scout" | "Lead" | "Designer" | "Chief" | "Inspector";

const firstLine = (body: string): string => body.trimStart().split("\n")[0]!;

const lastLine = (body: string): string => body.trimEnd().split("\n").at(-1)!.trim();

// Who signed a comment: a Team bot's role, "Claude Code" for the Owner's
// Claude Code session, or undefined for an unsigned comment (the Owner's).
// The signature is the last non-empty line, `— <Role> (Marketplace Team)`
// or `— Claude Code`, after an em dash.
const SIGNATURE = /^— (?:(Scout|Lead|Designer|Chief|Inspector) \(Marketplace Team\)|Claude Code)$/;

export const signature = (body: string): Role | "Claude Code" | undefined => {
  const signed = SIGNATURE.exec(lastLine(body));
  return signed ? ((signed[1] as Role | undefined) ?? "Claude Code") : undefined;
};

// The run a bot's note on the Team log is for: its first line, `Run: <run>`,
// named as in docs/team/schedule.yml.
export const runNoted = (body: string): string | undefined =>
  body.split("\n")[0]?.match(/^Run:\s*(.+?)\s*$/)?.[1];

// Chief's note on the Ticket it starts or retries (chief.md): `Started:
// <label>` or `Retry: <label> (<why>)`, the label with or without backticks.
const START_OR_RETRY = /^(Started|Retry): `?(agent:[\w-]+)`?/;

export const startOrRetry = (body: string): { retry: boolean; label: string } | undefined => {
  const note = START_OR_RETRY.exec(body);
  return note ? { retry: note[1] === "Retry", label: note[2]! } : undefined;
};

// What Inspector decided (docs/team/inspector.md, "Record it"; "Send
// back"), from a comment's first line: `**Inspector: <decision> at
// `<sha>`**` on a PR, or `**Inspector: send back** …` on its Ticket, which
// names no commit. Inspector has also written it without the bold, with a
// short sha, and with more after it (`Inspector: merged at `53fd704`. Owner
// approved …`). The decision is free text: `merge`, `merged`, `send back`,
// `Owner`, `not merging`, `merged One-way door`. The commit is left off.
const DECISION = /^(?:\*\*)?Inspector: (.+?)(?: at `[0-9a-f]{7,40}`)?(?:\*\*|[.,]|$)/;

export const inspectorDecision = (body: string): string | undefined =>
  DECISION.exec(firstLine(body))?.[1];

// A question to the Owner: first line **Owner:**, then the question
// (README, "The Owner decides").
export const ownerQuestion = (body: string): boolean => firstLine(body).startsWith("**Owner:**");

// A role's answer to the questions on a Ticket: a comment headed
// **Decisions** (README, "Who answers a question").
export const decisions = (body: string): boolean => firstLine(body).startsWith("**Decisions**");
