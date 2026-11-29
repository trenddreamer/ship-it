// Arithmetic on docs/team/schedule.yml's times, which are South African
// time (SAST, UTC+2, with no daylight saving), whatever the time zone of
// the machine that runs it.
import type { Schedule } from "./schedule.ts";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SAST = 2 * HOUR;

// As getUTCDay counts them, from Sunday.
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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A GitHub timestamp as SAST, as the report says it: "Tue 1 Dec 17:40". A
// slot is named by its start: "Tue 1 Dec 17:00".
export const sast = (time: string): string => {
  const local = new Date(Date.parse(time) + SAST);
  const weekday = WEEKDAYS[local.getUTCDay()]!;
  return `${weekday[0]!.toUpperCase()}${weekday.slice(1)} ${local.getUTCDate()} ${MONTHS[local.getUTCMonth()]} ${local.toISOString().slice(11, 16)}`;
};
