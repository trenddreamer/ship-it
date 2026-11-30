import { describe, expect, it } from "vitest";
import { verdictOutcome, wantedRules } from "./verdict.ts";

const verdict = (standards: string, spec: string) =>
  [
    `## Standards: ${standards}`,
    "Follows the standards.",
    "",
    `## Spec: ${spec}`,
    "Does what the ticket asked.",
    "",
    "## Rules this review wanted and could not find",
    "None.",
    "",
  ].join("\n");

describe("verdictOutcome", () => {
  it("passes when both axes pass", () => {
    expect(verdictOutcome(verdict("PASS", "PASS"))).toBe("pass");
  });

  it.each([
    ["the standards", "CHANGES REQUESTED", "PASS"],
    ["the spec", "PASS", "CHANGES REQUESTED"],
    ["both axes", "CHANGES REQUESTED", "CHANGES REQUESTED"],
  ])("requests changes when %s ask for them", (_axis, standards, spec) => {
    expect(verdictOutcome(verdict(standards, spec))).toBe("changes-requested");
  });

  it("requests changes when CI failed, even though both axes pass", () => {
    expect(verdictOutcome(`${verdict("PASS", "PASS")}\n## CI: FAILED\nCI failed.\n`)).toBe(
      "changes-requested",
    );
  });

  it.each(["PASSED", "RUNNING", "NOT STARTED", "DID NOT FINISH"])(
    "passes when CI says %s and both axes pass",
    (ci) => {
      expect(verdictOutcome(`${verdict("PASS", "PASS")}\n## CI: ${ci}\nCI.\n`)).toBe("pass");
    },
  );

  it("reads CI's heading only at the start of a line, in any case and spacing", () => {
    expect(verdictOutcome(`${verdict("PASS", "PASS")}\nSee \`## CI: FAILED\`.\n`)).toBe("pass");
    expect(verdictOutcome(`${verdict("PASS", "PASS")}\n## CI:   failed\n`)).toBe(
      "changes-requested",
    );
  });

  it("finds no verdict when the run wrote none, whatever CI said", () => {
    expect(verdictOutcome("No verdict.\n\n## CI: FAILED\nCI failed.\n")).toBe("none");
  });

  it("finds no verdict when the run wrote none", () => {
    expect(
      verdictOutcome(
        "The review run produced no verdict. See the logs. Add `agent:review` to its Ticket to retry.\n",
      ),
    ).toBe("none");
  });

  it("reads the headings only, not the words in the reasoning under them", () => {
    const quoted = verdict("PASS", "PASS").replace(
      "Follows the standards.",
      "Nothing here earns a CHANGES REQUESTED.\n## Standards notes: CHANGES REQUESTED was considered.",
    );
    expect(verdictOutcome(quoted)).toBe("pass");
  });

  it("counts a heading only at the start of a line", () => {
    const quoted = verdict("PASS", "PASS").replace(
      "Follows the standards.",
      "A review that writes `## Spec: CHANGES REQUESTED` blocks the Ticket.",
    );
    expect(verdictOutcome(quoted)).toBe("pass");
    expect(verdictOutcome("Expected a `## Standards:` heading. None was written.\n")).toBe("none");
  });

  it("allows any spacing after an axis's colon", () => {
    expect(
      verdictOutcome(verdict("PASS", "PASS").replace("Spec: PASS", "Spec:   CHANGES REQUESTED")),
    ).toBe("changes-requested");
  });

  it("reads an axis's verdict whatever case it is written in", () => {
    expect(verdictOutcome(verdict("PASS", "Changes requested"))).toBe("changes-requested");
  });
});

// A passing verdict whose list of rules wanted holds these lines.
const withRules = (...lines: string[]) =>
  verdict("PASS", "PASS").replace("None.\n", [...lines, ""].join("\n"));

describe("wantedRules", () => {
  it("reads each item of the list of rules the review wanted", () => {
    expect(
      wantedRules(
        withRules("- **No rule on fixtures.** Each module copies them.", "- A rule that X."),
      ),
    ).toEqual(["**No rule on fixtures.** Each module copies them.", "A rule that X."]);
  });

  it("finds none when the review says none, as an item or in prose", () => {
    expect(wantedRules(verdict("PASS", "PASS"))).toEqual([]);
    expect(wantedRules(withRules("- None."))).toEqual([]);
    expect(wantedRules(withRules("- none"))).toEqual([]);
  });

  it("reads the list only up to the next heading or the workflow's footer", () => {
    const rules = withRules("", "- Wanted.", "", "## CI: PASSED", "- Not a rule.");
    const footer = withRules("- Wanted.", "", "---", "", "- Not a rule either.");

    expect(wantedRules(rules)).toEqual(["Wanted."]);
    expect(wantedRules(footer)).toEqual(["Wanted."]);
  });

  it("reads only that list, not the bullets under the axes", () => {
    const fixed = withRules("- Wanted.").replace("Follows the standards.", "- `abc123`: fixed.");

    expect(wantedRules(fixed)).toEqual(["Wanted."]);
  });

  it("finds none in a verdict with no such list", () => {
    expect(wantedRules("## Standards: PASS\n- `abc123`: fixed.\n")).toEqual([]);
    expect(wantedRules("- `abc123`: fixed.\n## Standards: PASS\n")).toEqual([]);
  });

  it("reads a list that ends the verdict, with no line after it", () => {
    expect(wantedRules(withRules("- Wanted.", "- Also wanted.").trimEnd())).toEqual([
      "Wanted.",
      "Also wanted.",
    ]);
  });

  it("ends the list only at a line that starts a heading or is the footer's `---`", () => {
    expect(
      wantedRules(withRules("- A rule on `## ` headings.", "-----", "- A rule after a rule.")),
    ).toEqual(["A rule on `## ` headings.", "A rule after a rule."]);
  });

  it("keeps a rule that only mentions none, and trims each item", () => {
    expect(
      wantedRules(withRules("- None of the modules share fixtures.", "- Use none", "-   None.  ")),
    ).toEqual(["None of the modules share fixtures.", "Use none"]);
  });
});
