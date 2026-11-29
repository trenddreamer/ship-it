// Arithmetic on docs/team/schedule.yml's times. They are all SAST (UTC+2,
// no daylight saving), whatever the time zone of the machine that runs it.
import type { Schedule } from "./schedule.ts";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SAST = 2 * HOUR;

// In getUTCDay's order, Sunday first.
const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

// One slot on one day: the schedule's slot, and the instant it starts.
export type SlotTime = Schedule["slots"][number] & { start: string };

// The slot a GitHub timestamp falls in: the latest slot at or before it, as
// long as it is still within that slot's `slot_hours`. Undefined when it
// falls outside every slot. A slot lasts a day at most, so it starts today
// or yesterday.
export const slotOf = (schedule: Schedule, time: string): SlotTime | undefined => {
  // The arithmetic is on SAST times written as if they were UTC.
  const local = Date.parse(time) + SAST;
  const today = Math.floor(local / DAY) * DAY;
  let latest: { slot: Schedule["slots"][number]; at: number } | undefined;
  for (const day of [today - DAY, today]) {
    const weekday = WEEKDAYS[new Date(day).getUTCDay()]!;
    for (const slot of schedule.slots) {
      const [hours, minutes] = slot.time.split(":").map(Number) as [number, number];
      const at = day + hours * HOUR + minutes * MINUTE;
      if (slot.days.includes(weekday) && at <= local && (!latest || at > latest.at))
        latest = { slot, at };
    }
  }
  if (!latest || local >= latest.at + schedule.slot_hours * HOUR) return undefined;
  return { ...latest.slot, start: new Date(latest.at - SAST).toISOString() };
};

const DAY_AND_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Johannesburg",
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
