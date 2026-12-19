"use server";

import {
  goalMonthSchema,
  weeklyGoalSchema,
  workEntriesSchema,
  type WorkHours,
} from "@/app/schema/work-hours";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import {
  generateAccessKey,
  readAccessKey,
  writeAccessKey,
} from "@/lib/invoice-access-key";
import {
  readWorkHours,
  setWeeklyGoal,
  syncWorkEntries,
  TooManyWorkEntriesError,
} from "@/lib/work-hours-store";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { z } from "zod";

interface WorkHoursResult {
  ok: boolean;
  data?: WorkHours;
  error?: string;
}

function toErrorResult(error: unknown): WorkHoursResult {
  if (error instanceof TooManyWorkEntriesError) {
    return { ok: false, error: error.message };
  }

  console.error("Work hours action failed:", error);
  Sentry.captureException(error);

  return { ok: false, error: "Could not reach your hours on the server." };
}

async function change(
  run: (accessKey: string) => Promise<WorkHours>,
): Promise<WorkHoursResult> {
  const ip =
    headers().get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  if (
    !checkInMemoryRateLimit({
      identifier: `work-hours:${ip}`,
      limit: 120,
      windowMs: 60 * 60 * 1000,
    }).success
  ) {
    return { ok: false, error: "Too many changes. Please try again later." };
  }

  // As with invoices, a key is only minted when something is actually stored
  const existingKey = readAccessKey();
  const accessKey = existingKey ?? generateAccessKey();

  try {
    const data = await run(accessKey);

    if (!existingKey) {
      writeAccessKey(accessKey);
    }

    return { ok: true, data };
  } catch (error) {
    return toErrorResult(error);
  }
}

export async function getWorkHoursAction(): Promise<WorkHoursResult> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: true, data: { entries: [], goals: {}, syncedAt: null } };
  }

  try {
    return { ok: true, data: await readWorkHours(accessKey) };
  } catch (error) {
    return toErrorResult(error);
  }
}

/** Takes over rows copied from the Google Sheet. */
export async function syncWorkEntriesAction(
  entries: unknown,
): Promise<WorkHoursResult> {
  const parsed = workEntriesSchema.safeParse(entries);

  if (!parsed.success) {
    return { ok: false, error: "Those rows could not be read." };
  }

  return change((accessKey) => syncWorkEntries(accessKey, parsed.data));
}

const goalInput = z.object({ month: goalMonthSchema, goal: weeklyGoalSchema });

export async function setWeeklyGoalAction(
  input: unknown,
): Promise<WorkHoursResult> {
  const parsed = goalInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That goal could not be read." };
  }

  const { month, goal } = parsed.data;

  return change((accessKey) => setWeeklyGoal(accessKey, month, goal));
}
