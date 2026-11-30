// Every Flag's threshold, in one place (spec #118, "The Flags and their
// thresholds"), so an audit can tune one with a one-line change. The rule
// that raises each Flag is in its family's folder.
export const THRESHOLDS = {
  // The same failure cause this many times or more in the 24 hours.
  sameFailureCause: 2,
  // Claude's usage limits hit in the 24 hours, this many or more: each is
  // flagged.
  usageLimits: 1,
  // Starts outside a slot in the 24 hours, this many or more.
  startsOutsideSlot: 1,
  // Tickets a slot started past its budget, this many or more.
  startsOverBudget: 1,
  // A passed PR with no decision from Inspector after this many of
  // Inspector's runs have come due since its verdict.
  inspectorRunsDue: 1,
  // Fewer Tickets than `under` at `ready-for-agent`, or more than `over`.
  readyQueue: { under: 3, over: 10 },
  // An **Owner:** question unanswered for more than this many hours.
  ownerQuestionHours: 24,
  // A bot with no note on the Team log this many minutes after a run it was
  // due has missed it.
  teamLogNoteWithinMinutes: 60,
  // This week's Team log not open this many minutes after Monday 00:00 SAST,
  // when the workflow opens it.
  teamLogOpenWithinMinutes: 60,
};
