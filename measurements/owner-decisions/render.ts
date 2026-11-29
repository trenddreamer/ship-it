// The Owner's decisions' part of a section of measurements.md.
import type { OwnerDecisions, Question } from "./owner-decisions.ts";

const waits = (heading: string, questions: Question[]): string[] =>
  questions.length === 0
    ? [`${heading}: none.`]
    : [
        `${heading}:`,
        "",
        ...questions.map(({ question, hours }) => `- ${hours} hours, [question](${question})`),
      ];

export const renderOwnerDecisions = (day: OwnerDecisions, week: OwnerDecisions): string[] => [
  "| | 24 hours | Week so far |",
  "|---|---|---|",
  `| Tickets sent to the Owner | ${day.sent.length} | ${week.sent.length} |`,
  `| Decisions made | ${day.answered.length} | ${week.answered.length} |`,
  "",
  ...waits("How long the decisions made in the 24 hours waited", day.answered),
  "",
  ...waits("How long the decisions made in the week so far waited", week.answered),
  "",
  ...waits("Questions to the Owner waiting now", day.waiting),
];
