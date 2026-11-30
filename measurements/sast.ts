// Time as the Measurements tell it: South African time (SAST, UTC+2, with
// no daylight saving), whatever the time zone of the machine that runs
// them. Every family's times and gaps go through here.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;
// How far SAST is ahead of UTC. Arithmetic on SAST days adds it, works on
// the SAST time as if it were UTC, and takes it off again.
export const SAST = 2 * HOUR;
export const TIME_ZONE = "Africa/Johannesburg";

const DAY_AND_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// A GitHub timestamp as SAST, as the report says it: "Tue 1 Dec 17:40". A
// slot is named by its start: "Tue 1 Dec 17:00". en-GB puts a comma after
// the weekday and before the time.
export const sast = (time: string): string =>
  DAY_AND_TIME.format(new Date(time)).replaceAll(",", "");

const DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

// The SAST date of a GitHub timestamp: "30 Nov 2026".
export const sastDate = (time: string): string => DATE.format(new Date(time));

// Monday 00:00 SAST of the week a GitHub timestamp falls in.
export const mondayOf = (time: string): string => {
  const local = Date.parse(time) + SAST;
  const day = Math.floor(local / DAY) * DAY;
  // getUTCDay counts from Sunday; the week starts on Monday.
  const daysSinceMonday = (new Date(day).getUTCDay() + 6) % 7;
  return new Date(day - daysSinceMonday * DAY - SAST).toISOString();
};

// The whole minutes from one GitHub timestamp to another.
export const minutesBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / MINUTE);

// The hours from one GitHub timestamp to another, to a tenth.
export const hoursBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / (HOUR / 10)) / 10;
