"use server";

import {
  timesheetRecordInputSchema,
  type TimesheetRecord,
} from "@/app/schema/timesheet-record";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import {
  generateAccessKey,
  readAccessKey,
  writeAccessKey,
} from "@/lib/invoice-access-key";
import {
  listTimesheetRecords,
  removeTimesheetRecord,
  saveTimesheetRecord,
  TimesheetRecordNotFoundError,
  TooManyTimesheetRecordsError,
} from "@/lib/timesheet-store";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { z } from "zod";

interface ActionResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function toErrorResult(error: unknown): ActionResult<never> {
  if (
    error instanceof TimesheetRecordNotFoundError ||
    error instanceof TooManyTimesheetRecordsError
  ) {
    return { ok: false, error: error.message };
  }

  console.error("Timesheet log action failed:", error);
  Sentry.captureException(error);

  return {
    ok: false,
    error: "Could not reach the timesheet log on the server.",
  };
}

function isRateLimited() {
  const ip =
    headers().get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  return !checkInMemoryRateLimit({
    identifier: `timesheets:${ip}`,
    limit: 120,
    windowMs: 60 * 60 * 1000,
  }).success;
}

/** The caller's sent timesheets; empty when there is no access key yet. */
export async function getTimesheetRecordsAction(): Promise<
  ActionResult<{ records: TimesheetRecord[] }>
> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: true, data: { records: [] } };
  }

  try {
    return {
      ok: true,
      data: { records: await listTimesheetRecords(accessKey) },
    };
  } catch (error) {
    return toErrorResult(error);
  }
}

const saveInput = z.object({
  id: z.string().min(1).max(100).optional(),
  record: timesheetRecordInputSchema,
});

/** Logs a sent timesheet, or changes the entry with `id`. */
export async function saveTimesheetRecordAction(
  input: unknown,
): Promise<ActionResult<{ record: TimesheetRecord }>> {
  const parsed = saveInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That timesheet entry could not be read." };
  }

  if (isRateLimited()) {
    return { ok: false, error: "Too many changes. Please try again later." };
  }

  // As with invoices, a key is only minted when something is actually stored
  let accessKey = readAccessKey();
  const isNewKey = !accessKey;

  if (!accessKey) {
    accessKey = generateAccessKey();
  }

  try {
    const record = await saveTimesheetRecord(
      accessKey,
      parsed.data.record,
      parsed.data.id,
    );

    if (isNewKey) {
      writeAccessKey(accessKey);
    }

    return { ok: true, data: { record } };
  } catch (error) {
    return toErrorResult(error);
  }
}

export async function deleteTimesheetRecordAction(
  id: unknown,
): Promise<ActionResult<null>> {
  const parsed = z.string().min(1).max(100).safeParse(id);
  const accessKey = readAccessKey();

  if (!parsed.success || !accessKey) {
    return { ok: false, error: "No timesheet entry to delete." };
  }

  if (isRateLimited()) {
    return { ok: false, error: "Too many changes. Please try again later." };
  }

  try {
    await removeTimesheetRecord(accessKey, parsed.data);

    return { ok: true, data: null };
  } catch (error) {
    return toErrorResult(error);
  }
}
