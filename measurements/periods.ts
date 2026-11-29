// The stretches of time the Measurements count over. Every boundary is in
// South African time (SAST, UTC+2, with no daylight saving), whatever the
// time zone of the machine that runs them.
export type Period = { start: string; end: string };

export type Periods = {
  // The 24 hours to the latest 05:00 at or before `now`.
  day: Period;
  // From Monday 00:00 of that 05:00's week to that 05:00.
  week: Period;
  // Only when that 05:00 is a Monday's: the full week before, Monday 00:00
  // to Monday 00:00, and the week before that, for Monday's comparison.
  lastWeek?: Period;
  weekBefore?: Period;
  // What the candidates for judgement cover: the week so far, and on a
  // Monday the whole week before too, for Chief's weekly report.
  candidates: Period;
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const SAST = 2 * HOUR;
const DAY_ENDS = 5 * HOUR;

// The arithmetic is on SAST times written as if they were UTC.
const iso = (sastTime: number): string => new Date(sastTime - SAST).toISOString();

export const periods = (now: Date): Periods => {
  const local = now.getTime() + SAST;
  // The latest 05:00 at or before now.
  const end = Math.floor((local - DAY_ENDS) / DAY) * DAY + DAY_ENDS;
  // getUTCDay counts from Sunday; the week starts on Monday.
  const daysSinceMonday = (new Date(end).getUTCDay() + 6) % 7;
  const monday = end - DAY_ENDS - daysSinceMonday * DAY;
  const day = { start: iso(end - DAY), end: iso(end) };
  const week = { start: iso(monday), end: iso(end) };
  if (daysSinceMonday !== 0) return { day, week, candidates: week };
  return {
    day,
    week,
    lastWeek: { start: iso(monday - WEEK), end: iso(monday) },
    weekBefore: { start: iso(monday - 2 * WEEK), end: iso(monday - WEEK) },
    candidates: { start: iso(monday - WEEK), end: iso(end) },
  };
};

// Whether a GitHub timestamp falls in the period: from its start, up to and
// not including its end.
export const within = (period: Period, time: string): boolean => {
  const at = Date.parse(time);
  return at >= Date.parse(period.start) && at < Date.parse(period.end);
};
