// Claude Code's message when the subscription's usage runs out, as an agent
// run prints it: "You've hit your 5-hour limit · resets 9:10pm (UTC)". No
// agent on that subscription can work again until the reset. The reset is
// optional here, so a message that names none still counts.
const LIMIT = /You['’]ve hit your [^·\n]*?limit(?: · resets [^\n(]*\([^)\n]*\))?/;

// The same message, only once its reset has arrived: what a line still being
// written must show before it counts, so the reset is never cut off.
const LIMIT_WITH_RESET = /You['’]ve hit your [^·\n]*?limit · resets [^\n(]*\([^)\n]*\)/;

// Terminal colour codes, which would split the message.
// oxlint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g;

// Sandcastle prints each tool call on a line starting `◇`, with the command
// in it. An agent that greps for this message is not out of usage.
const isToolCall = (line: string): boolean => line.startsWith("◇");

const find = (text: string, limit: RegExp): string | null => {
  for (const line of text.replace(ANSI, "").split(/[\r\n]/)) {
    if (isToolCall(line)) continue;
    const found = line.match(limit);
    if (found) return found[0];
  }
  return null;
};

// Claude's message in the text, or null when the limit doesn't show.
export const usageLimit = (text: string): string | null => find(text, LIMIT);

// Which limit Claude's message in the text names: the five-hour window's or
// the week's ("You've hit your weekly limit"). Claude may name another, as
// an Opus limit. Null when no limit shows. The Measurements count each kind.
export type LimitKind = "five-hour" | "weekly" | "other";

const KINDS: Record<string, LimitKind> = { "5-hour": "five-hour", weekly: "weekly" };

export const limitKind = (text: string): LimitKind | null => {
  const message = usageLimit(text);
  if (message === null) return null;
  const named = message.match(/hit your (.*) limit/)?.[1] ?? "";
  return KINDS[named] ?? "other";
};

// Reads an agent's output a chunk at a time, as it streams, and returns
// Claude's message from the chunk the limit shows in. A chunk can end
// mid-line, so the unfinished line is kept for the next one.
export const usageLimitWatcher = (): ((chunk: string) => string | null) => {
  let unfinished = "";
  return (chunk) => {
    const text = unfinished + chunk;
    const end = Math.max(text.lastIndexOf("\n"), text.lastIndexOf("\r")) + 1;
    unfinished = text.slice(end);
    return usageLimit(text.slice(0, end)) ?? find(unfinished, LIMIT_WITH_RESET);
  };
};
