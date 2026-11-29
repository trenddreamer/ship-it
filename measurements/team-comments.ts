// The Team's own comment formats, from its charters (docs/team/). The Team
// writes them through the Owner's account, and no Factory code writes or
// reads them, so their readers live here, with the Measurements. They are
// tested through `measure`, by the families and the candidates that use them.

export const ROLES = ["Scout", "Lead", "Designer", "Chief", "Inspector"] as const;
export type Role = (typeof ROLES)[number];

// Who signed a comment (docs/team/README.md, "Trust"): its last non-empty
// line is `— <Role> (Marketplace Team)` from a Team bot, or `— Claude Code`
// from the Owner's Claude Code session. Undefined for a comment with
// neither, which from the Owner's account is the Owner's own.
export const signature = (body: string): Role | "Claude Code" | undefined => {
  const last = body
    .split("\n")
    .map((line) => line.trim())
    .findLast((line) => line !== "");
  if (last === "— Claude Code") return "Claude Code";
  return ROLES.find((role) => last === `— ${role} (Marketplace Team)`);
};

// What Inspector decided (docs/team/inspector.md, "Record it"; "Send
// back"), from a comment's first line: `**Inspector: <decision> at
// `<sha>`**` on a PR, or `**Inspector: send back** …` on its Ticket, which
// names no commit. Inspector has also written it without the bold, with a
// short sha, and with more after it (`Inspector: merged at `53fd704`. Owner
// approved …`). The decision is free text: `merge`, `merged`, `send back`,
// `Owner`, `not merging`, `merged One-way door`.
export type InspectorDecision = { decision: string; sha?: string };

const DECISION = /^(?:\*\*)?Inspector: (.+?)(?: at `([0-9a-f]{7,40})`)?(?:\*\*|[.,]|$)/;

export const inspectorDecision = (body: string): InspectorDecision | undefined => {
  const [, decision, sha] = DECISION.exec(body.trimStart().split("\n")[0] ?? "") ?? [];
  if (!decision) return undefined;
  return sha ? { decision, sha } : { decision };
};
