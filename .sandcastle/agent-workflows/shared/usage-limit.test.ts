import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { limitKind, usageLimit, usageLimitWatcher } from "./usage-limit";

const MESSAGE = "You've hit your 5-hour limit · resets 9:10pm (UTC)";

describe("usageLimit", () => {
  it("finds Claude's message where Sandcastle prints the agent's text", () => {
    expect(usageLimit(`│\n│  ${MESSAGE}\n▲  [review] Agent idle for 1 minute`)).toBe(MESSAGE);
  });

  it("finds it in the error the run ends with", () => {
    expect(usageLimit(`AgentError: claude-code exited with code 1:\n${MESSAGE}\n`)).toBe(MESSAGE);
  });

  it("takes the first of several run together on one line, reset and all", () => {
    expect(
      usageLimit(
        "│  Now writing the four files.You've hit your 5-hour limit · resets 4pm (UTC)You've hit your 5-hour limit · resets 4pm (UTC)",
      ),
    ).toBe("You've hit your 5-hour limit · resets 4pm (UTC)");
  });

  it("finds any kind of limit, with a curly apostrophe", () => {
    expect(
      usageLimit("You’ve hit your weekly limit · resets Dec 3, 9am (Africa/Johannesburg)"),
    ).toBe("You’ve hit your weekly limit · resets Dec 3, 9am (Africa/Johannesburg)");
  });

  it("finds a limit that names no reset", () => {
    expect(usageLimit("│  You've hit your 5-hour limit\n")).toBe("You've hit your 5-hour limit");
  });

  it("reads through terminal colour codes, even inside the message", () => {
    expect(
      usageLimit(
        `\u001b[2m│\u001b[22m  You\u001b[38;5;208m've hit your 5-hour limit\u001b[39m · resets 9:10pm (UTC)`,
      ),
    ).toBe(MESSAGE);
  });

  it("is null when the limit doesn't show", () => {
    expect(usageLimit("│  Fixed the banner text.\n◇  Bash(npm run check)\n")).toBeNull();
  });

  it("ignores a tool call that carries the message", () => {
    expect(usageLimit(`◇  Bash(grep -rn "${MESSAGE}" .)\n`)).toBeNull();
  });

  it("ignores a message that is only a mention of a limit", () => {
    expect(usageLimit("The page has hit your limit of ten Vendors.")).toBeNull();
  });
});

describe("limitKind", () => {
  it("tells the five-hour limit", () => {
    expect(limitKind(MESSAGE)).toBe("five-hour");
    expect(limitKind("You've hit your 5-hour limit")).toBe("five-hour");
  });

  it("tells the weekly limit, with a curly apostrophe", () => {
    expect(
      limitKind("You’ve hit your weekly limit · resets Dec 3, 9am (Africa/Johannesburg)"),
    ).toBe("weekly");
  });

  it("finds the message in the Factory's comment that quotes it", () => {
    expect(
      limitKind(
        `Explore run **stopped by Claude's usage limit**: "You've hit your weekly limit · resets Dec 3, 9am (UTC)". Labelled \`agent:limit\` — [logs](https://github.com/o/r/actions/runs/1).`,
      ),
    ).toBe("weekly");
  });

  it("calls any other limit Claude names another", () => {
    expect(limitKind("You've hit your Opus limit · resets 4pm (UTC)")).toBe("other");
    expect(limitKind("You've hit your 5-hour Opus limit")).toBe("other");
  });

  it("is null when no limit shows", () => {
    expect(limitKind("The page has hit your weekly limit of ten Vendors.")).toBeNull();
  });
});

describe("usageLimitWatcher", () => {
  it("finds the message once its line ends, across chunks", () => {
    const watch = usageLimitWatcher();
    expect(watch("│  You've hit your 5-hour lim")).toBeNull();
    expect(watch("it · resets 9:10pm (UTC)\n")).toBe(MESSAGE);
  });

  it("finds it on a line still being written, once the reset has arrived", () => {
    const watch = usageLimitWatcher();
    expect(watch("│  You've hit your 5-hour limit")).toBeNull();
    expect(watch(" · resets 9:10pm (UTC)")).toBe(MESSAGE);
  });

  it("finds a message with no reset once its line ends", () => {
    const watch = usageLimitWatcher();
    expect(watch("│  You've hit your 5-hour limit")).toBeNull();
    expect(watch("\n")).toBe("You've hit your 5-hour limit");
  });

  it("never joins two lines", () => {
    const watch = usageLimitWatcher();
    expect(watch("│  You've hit your 5-hour\n")).toBeNull();
    expect(watch(" limit · resets 9:10pm (UTC)\n")).toBeNull();
  });

  it("forgets a line once it has ended", () => {
    const watch = usageLimitWatcher();
    expect(watch(`${MESSAGE}\n`)).toBe(MESSAGE);
    expect(watch("│  ok\n")).toBeNull();
  });

  it("ends a line at a carriage return too", () => {
    const watch = usageLimitWatcher();
    expect(watch(`◇  Bash(echo "${MESSAGE}")\r│  ok`)).toBeNull();
    expect(watch(`\r${MESSAGE}`)).toBe(MESSAGE);
  });

  it("keeps a tool call it is still writing out", () => {
    const watch = usageLimitWatcher();
    expect(watch(`◇  Bash(grep "${MESSAGE}"`)).toBeNull();
  });
});

// The CLI around the rule, run on a stand-in agent.
describe("stop-at-usage-limit.ts", () => {
  const cli = path.join(import.meta.dirname, "stop-at-usage-limit.ts");
  const tsx = path.resolve("node_modules/.bin/tsx");

  const runAgent = (script: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usage-limit-"));
    const output = path.join(dir, "github-output");
    fs.writeFileSync(output, "");
    const started = Date.now();
    const result = spawnSync(tsx, [cli, process.execPath, "-e", script], {
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: output },
      timeout: 30_000,
    });
    return {
      ...result,
      seconds: (Date.now() - started) / 1000,
      output: fs.readFileSync(output, "utf8"),
    };
  };

  it("stops an agent that went quiet after the limit, and records the message", () => {
    const run = runAgent(
      `console.log(${JSON.stringify(`│  ${MESSAGE}`)}); setTimeout(() => {}, 60_000);`,
    );
    expect(run.status).toBe(1);
    expect(run.seconds).toBeLessThan(15);
    expect(run.stdout).toContain(MESSAGE);
    expect(run.output).toBe(`usage-limit=${MESSAGE}\n`);
  });

  it("passes the agent's output through and exits with its code", () => {
    const run = runAgent(`console.log("working"); console.error("a warning"); process.exit(3);`);
    expect(run.status).toBe(3);
    expect(run.stdout).toBe("working\n");
    expect(run.stderr).toBe("a warning\n");
    expect(run.output).toBe("");
  });
}, 60_000);
