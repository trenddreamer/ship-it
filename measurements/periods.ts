// The stretches of time the Measurements count over. Every boundary is in
// South African time (SAST, UTC+2, with no daylight saving), whatever the
// time zone of the machine that runs them.
export type Period = { start: string; end: string };

export type Periods = {
  // The 24 hours to the latest 05:00 at or before `now`.
  day: Period;
  // From Monday 00:00 of that 05:00's week to that 05:00.
  week: Period;
  // What the candidates for judgement cover: from Monday 00:00 of the week
  // the 24 hours start in, to that 05:00. It is the week so far, except on
  // Monday, when it is the whole week before too, for Chief's weekly report.
  candidates: Period;
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SAST = 2 * HOUR;
const DAY_ENDS = 5 * HOUR;

// The arithmetic is on SAST times written as if they were UTC.
const iso = (sastTime: number): string => new Date(sastTime - SAST).toISOString();

// Monday 00:00 of the week holding a day's 05:00. getUTCDay counts from
// Sunday; the week starts on Monday.
const mondayOf = (fiveAm: number): number =>
  fiveAm - DAY_ENDS - ((new Date(fiveAm).getUTCDay() + 6) % 7) * DAY;

export const periods = (now: Date): Periods => {
  const local = now.getTime() + SAST;
  // The latest 05:00 at or before now.
  const end = Math.floor((local - DAY_ENDS) / DAY) * DAY + DAY_ENDS;
  return {
    day: { start: iso(end - DAY), end: iso(end) },
    week: { start: iso(mondayOf(end)), end: iso(end) },
    candidates: { start: iso(mondayOf(end - DAY)), end: iso(end) },
  };
};

// Whether a GitHub timestamp falls in the period: from its start, up to and
// not including its end.
export const within = (period: Period, time: string): boolean => {
  const at = Date.parse(time);
  return at >= Date.parse(period.start) && at < Date.parse(period.end);
};
