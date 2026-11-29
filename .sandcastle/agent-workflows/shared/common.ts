import * as fs from "node:fs";
import * as path from "node:path";
import * as sandcastle from "@ai-hero/sandcastle";

// Sandcastle's default completion signal. Every prompt ends by asking for it,
// so a run that stops without it ("reached 1 iteration(s) without completion
// signal") stopped before the work was done.
export const DONE = "<promise>COMPLETE</promise>";

export const outputDir = (): string => process.env.OUTPUT_DIR ?? "/tmp";

export const required = (name: string): string => {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return value;
};

export const writeJson = (filename: string, value: unknown): void => {
  fs.mkdirSync(outputDir(), { recursive: true });
  fs.writeFileSync(path.join(outputDir(), filename), JSON.stringify(value, null, 2));
};

// The one agent every factory workflow runs. It authenticates with a Claude
// subscription. To bill the API instead, pass ANTHROPIC_API_KEY here and in
// the workflow's env in place of CLAUDE_CODE_OAUTH_TOKEN.
//
// Sandcastle runs every agent with its permission checks skipped, so it can
// use any tool. Claude Code also accepts `permissionMode: "auto"` here for
// AI-mediated approvals instead (Claude only; other agents don't offer it).
//
// Every run uses this model and Claude Code's default effort, with one
// exception: review's two axis sub-agents run on Sonnet (review/prompt.md).
// The extraction pass (run-with-extraction.ts) resumes the run's session, so
// it stays on this model: reading the session from this model's cache costs
// less than a smaller model reading it fresh.
export const claudeAgent = () =>
  sandcastle.claudeCode("claude-opus-5-5", {
    env: {
      CLAUDE_CODE_OAUTH_TOKEN: required("CLAUDE_CODE_OAUTH_TOKEN"),
    },
  });
