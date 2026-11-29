// docs/team/schedule.yml: the Slots and each bot's routines. The file's own
// comments say what each field means. The workflow turns the YAML into JSON
// with `yq` (as it does repos.yml), so no YAML parser is needed here, and
// `measure` checks it against this schema before reading it.
import { z } from "zod/v4";

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

// "HH:MM", 24-hour, SAST.
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time is HH:MM, 00:00 to 23:59");
const days = z.array(z.enum(DAYS)).min(1);

const slot = z.strictObject({ days, time, budget: z.int().positive() });

const timedRoutine = z.strictObject({ run: z.string().min(1), days, times: z.array(time) });
const slotRoutine = z.strictObject({
  run: z.string().min(1),
  at: z.literal("slots"),
  minutes_before: z.int().positive().optional(),
});

const scheduleSchema = z.strictObject({
  // The file's times are SAST, and the Measurements count in SAST.
  timezone: z.literal("Africa/Johannesburg"),
  // A slot lasts from its time for this many hours: its Claude window.
  slot_hours: z.int().min(1).max(24),
  slots: z.array(slot).min(1),
  routines: z.record(z.string(), z.array(z.union([timedRoutine, slotRoutine]))),
});

export type Schedule = z.infer<typeof scheduleSchema>;

export const parseSchedule = (schedule: unknown): Schedule => {
  const parsed = scheduleSchema.safeParse(schedule);
  if (!parsed.success)
    throw new Error(
      `docs/team/schedule.yml is not as its schema says:\n${z.prettifyError(parsed.error)}`,
    );
  return parsed.data;
};
