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

// Inspector's decision on a pull request (docs/team/inspector.md):
// `**Inspector: <decision> at `<head commit>`**`. The bold is sometimes
// left off, the commit is short or full, and the decision is free text
// (`merge`, `merged`, `send back`, `Owner`, `not merging`, `merged One-way
// door`). A send-back on a Ticket (`**Inspector: send back** (round 1 of
// 2)`) names no commit of its own, and is not one.
export type InspectorDecision = { decision: string; sha: string };

const INSPECTOR_DECISION = /^(?:\*\*)?Inspector: ([^*`\n]+?) at `([0-9a-f]{7,40})`/m;

export const inspectorDecision = (body: string): InspectorDecision | undefined => {
  const match = INSPECTOR_DECISION.exec(body);
  return match?.[1] && match[2] ? { decision: match[1], sha: match[2] } : undefined;
};
