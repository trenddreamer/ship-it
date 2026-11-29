// The candidates' part of measurements.md: each kind under its own heading,
// each candidate with its link, and the rounds by Ticket. Nothing is
// collected or judged here.
import type { Candidate, Candidates } from "./candidates.ts";

const line = ({ where, text, url }: Candidate): string => `${where}: ${text} [link](${url})`;

const list = (candidates: Candidate[]): string[] =>
  candidates.length === 0 ? ["None."] : candidates.map((candidate) => `- ${line(candidate)}`);

const rounds = (byTicket: Candidates["rounds"]): string[] =>
  byTicket.length === 0
    ? ["None."]
    : byTicket.flatMap(({ ticket, candidates }) => [
        `- ${ticket ?? "No Ticket found"}:`,
        ...candidates.map((candidate) => `  - ${line(candidate)}`),
      ]);

export const renderCandidates = (candidates: Candidates): string[] => [
  "### Rounds",
  "",
  ...rounds(candidates.rounds),
  "",
  "### Reviews against a Decision",
  "",
  ...list(candidates.leftFindings),
  "",
  "### Findings that keep coming back",
  "",
  ...list(candidates.wantedRules),
  "",
  "### The Owner's corrections",
  "",
  ...list(candidates.ownerCorrections),
  "",
];
