import { z } from "zod";

/** How many worked entries are kept per access key. */
export const MAX_WORK_ENTRIES_PER_KEY = 5000;

/** A YYYY-MM-DD string that names a day that exists (no 2026-02-31). */
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);

    return (
      !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    );
  });

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** One row of the working-hours sheet. */
export const workEntrySchema = z.object({
  date: isoDay,
  start: time,
  end: time,
  hours: z.number().positive().max(24),
  description: z.string().trim().max(1500),
});

export const workEntriesSchema = z
  .array(workEntrySchema)
  .min(1)
  .max(MAX_WORK_ENTRIES_PER_KEY);

/** Hours to work per week, as a range. */
export const weeklyGoalSchema = z
  .object({
    min: z.number().nonnegative().max(168),
    max: z.number().positive().max(168),
  })
  .refine((goal) => goal.min <= goal.max, {
    message: "The lower goal cannot be above the upper goal.",
  });

export const goalMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const workHoursSchema = z.object({
  entries: z.array(workEntrySchema),
  /** Weekly goals by the month they start in, YYYY-MM. */
  goals: z.record(goalMonthSchema, weeklyGoalSchema),
  /** When entries were last taken over from the sheet. */
  syncedAt: z.string().nullable(),
  /** Rows of the last automatic sync that have a date but could not be used. */
  skipped: z.array(z.string()).optional(),
});

export type WorkEntry = z.infer<typeof workEntrySchema>;
export type WeeklyGoal = z.infer<typeof weeklyGoalSchema>;
export type WorkHours = z.infer<typeof workHoursSchema>;
