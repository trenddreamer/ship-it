// Arithmetic on docs/team/schedule.yml's times. They are all SAST (UTC+2,
// no daylight saving), whatever the time zone of the machine that runs it.
import type { Schedule } from "./schedule.ts";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SAST = 2 * HOUR;

// In getUTCDay's order, Sunday first.
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

// A run a bot was due to make: `bot` is its key in `routines`, `run` the
// routine's name, and `at` when it was due.
export type DueRun = { bot: string; run: string; at: string };

// "HH:MM" on the SAST day that starts at `day` (SAST written as if UTC), as
// a real instant.
const on = (day: number, time: string): number => {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return day + hours * HOUR + minutes * MINUTE - SAST;
};

// The runs one bot's routines make on one SAST day. A routine `at: slots` is
// due at each slot on that slot's days, `minutes_before` it.
const runsOn = (schedule: Schedule, day: number) => {
  const weekday = WEEKDAYS[new Date(day).getUTCDay()] as (typeof WEEKDAYS)[number];
  return Object.entries(schedule.routines).flatMap(([bot, routines]) =>
    routines.flatMap((routine) =>
      "at" in routine
        ? schedule.slots
            .filter((slot) => slot.days.includes(weekday))
            .map((slot) => ({
              bot,
              run: routine.run,
              at: on(day, slot.time) - (routine.minutes_before ?? 0) * MINUTE,
            }))
        : routine.days.includes(weekday)
          ? routine.times.map((time) => ({ bot, run: routine.run, at: on(day, time) }))
          : [],
    ),
  );
};

// Every run due from `start` up to and not including `end`, in time order.
export const dueRuns = (schedule: Schedule, start: string, end: string): DueRun[] => {
  const from = Date.parse(start);
  const to = Date.parse(end);
  const days: number[] = [];
  // And the day after, as a run minutes before a slot can fall the day before
  // the slot.
  for (let day = Math.floor((from + SAST) / DAY); day <= Math.floor((to + SAST) / DAY) + 1; day++)
    days.push(day * DAY);
  return days
    .flatMap((day) => runsOn(schedule, day))
    .filter(({ at }) => at >= from && at < to)
    .toSorted((a, b) => a.at - b.at)
    .map((run) => ({ ...run, at: new Date(run.at).toISOString() }));
};
