import { z } from "zod";

/** How a timesheet reached the client. */
export const TIMESHEET_CHANNELS = ["email", "portal", "chat", "other"] as const;

export type TimesheetChannel = (typeof TIMESHEET_CHANNELS)[number];

export const TIMESHEET_CHANNEL_LABELS: Record<TimesheetChannel, string> = {
  email: "Email",
  portal: "Client portal",
  chat: "Chat",
  other: "Other",
};

/** How many sent timesheets are kept per access key. */
export const MAX_TIMESHEET_RECORDS_PER_KEY = 500;

/** A YYYY-MM-DD string that names a day that exists (no 2026-02-31). */
const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || undefined);

/** What the user enters when logging a timesheet they sent. */
export const timesheetRecordInputSchema = z.object({
  /** The month the hours were worked in, YYYY-MM. */
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  client: z.string().trim().min(1).max(120),
  hours: z.number().nonnegative().max(1000),
  sentOn: isoDay,
  sentTo: optionalText(200),
  channel: z.enum(TIMESHEET_CHANNELS),
  /** The invoice this timesheet backs, by its number. */
  invoiceNumber: optionalText(60),
  /** The day the client confirmed the hours. */
  confirmedOn: isoDay.optional(),
  note: optionalText(500),
});

/** The biggest timesheet PDF that is kept with an entry. */
export const MAX_TIMESHEET_FILE_BYTES = 3_000_000;

export const timesheetRecordSchema = timesheetRecordInputSchema.extend({
  id: z.string().min(1).max(100),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Set when the entry was made by dropping a PDF: its name and SHA-256. */
  fileName: z.string().max(200).optional(),
  fileHash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});

export const timesheetRecordsSchema = z.array(timesheetRecordSchema);

export type TimesheetRecordInput = z.infer<typeof timesheetRecordInputSchema>;
export type TimesheetRecord = z.infer<typeof timesheetRecordSchema>;
