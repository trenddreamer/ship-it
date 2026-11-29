import { spawn } from "node:child_process";
import * as fs from "node:fs";
import { usageLimitWatcher } from "./usage-limit";

// Usage: stop-at-usage-limit.ts <command> [args...]
//
// Runs an agent script and passes its output through. Once Claude's usage
// limit shows in that output, the agent can do nothing until the reset, yet
// it may sit idle until Sandcastle's ten-minute timeout. So this stops it at
// once, exits 1, and sets the step's `usage-limit` output to Claude's
// message, which names the reset time. The workflow says so on the Ticket and
// labels it `agent:limit`. Otherwise it exits with the agent's own code.
const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Usage: stop-at-usage-limit.ts <command> [args...]");
  process.exit(1);
}

// In a process group of its own, so stopping it stops Claude and whatever
// Claude started too.
const agent = spawn(command, args, { stdio: ["inherit", "pipe", "pipe"], detached: true });
const stop = (signal: NodeJS.Signals) => {
  try {
    if (agent.pid) process.kill(-agent.pid, signal);
  } catch {
    // Already gone.
  }
};
// A cancelled run signals this process; the agent is outside its group.
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

let limit: string | null = null;

const hitLimit = (message: string) => {
  limit = message;
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `usage-limit=${message}\n`);
  }
  console.error(`::error::Claude's usage limit stopped this run: ${message}`);
  stop("SIGTERM");
  setTimeout(() => stop("SIGKILL"), 10_000).unref();
};

for (const [from, to] of [
  [agent.stdout, process.stdout],
  [agent.stderr, process.stderr],
] as const) {
  const watch = usageLimitWatcher();
  from.setEncoding("utf8");
  from.on("data", (chunk: string) => {
    to.write(chunk);
    if (limit) return;
    const message = watch(chunk);
    if (message) hitLimit(message);
  });
}

const finish = (code: number | null) => process.exit(limit ? 1 : (code ?? 1));
// `close` comes once the output is drained. A server the agent left running
// can hold the output open after the agent exits, so `exit` gives it a
// moment and no more.
agent.on("close", finish);
agent.on("exit", (code) => setTimeout(() => finish(code), 2_000));
