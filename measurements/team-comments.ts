// Readers of the Team's own comment formats (docs/team/). No Factory code
// writes them: the bots do, by their charters, so each reader accepts the
// variants the bots have really written. The families that read them test
// them through `measure`.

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
