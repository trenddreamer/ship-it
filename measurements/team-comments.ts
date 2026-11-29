// The Team's own comment formats, as their charters write them
// (docs/team/). No Factory code writes or reads them, so their readers live
// here, with the Measurements, and are tested through `measure`.

export const ROLES = ["Scout", "Lead", "Designer", "Chief", "Inspector"] as const;
export type Role = (typeof ROLES)[number];

// Who signed a comment: a role of the Marketplace Team (`— Chief
// (Marketplace Team)`), the Owner's Claude Code session (`— Claude Code`),
// or nobody, which is the Owner himself (README, the trust rule). The
// signature is the comment's last line that isn't blank.
const SIGNATURE = /^— (?:(\w+) \(Marketplace Team\)|(Claude Code))$/;

export const signature = (body: string): Role | "Claude Code" | undefined => {
  const last = body.trimEnd().split("\n").at(-1)?.trim() ?? "";
  const [, role, claudeCode] = last.match(SIGNATURE) ?? [];
  if (claudeCode) return "Claude Code";
  return ROLES.find((known) => known === role);
};

// Chief's note on the Ticket it starts or retries (chief.md): `Started:
// <label>` or `Retry: <label> (<why>)`, the label with or without backticks.
const START_OR_RETRY = /^(Started|Retry): `?(agent:[\w-]+)`?/;

export const startOrRetry = (body: string): { retry: boolean; label: string } | undefined => {
  const [, kind, label] = body.match(START_OR_RETRY) ?? [];
  return label ? { retry: kind === "Retry", label } : undefined;
};
