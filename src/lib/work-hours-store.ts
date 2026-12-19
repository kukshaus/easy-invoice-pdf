import {
  MAX_WORK_ENTRIES_PER_KEY,
  workHoursSchema,
  type WeeklyGoal,
  type WorkEntry,
  type WorkHours,
} from "@/app/schema/work-hours";
import { isValidAccessKey } from "@/lib/invoice-access-key";
import { mergeEntries, parseSheetRows } from "@/lib/work-hours";
import * as Sentry from "@sentry/nextjs";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Worked entries and weekly goals, one JSON file per access key next to the
 * invoices: `<key>.hours.json`. The Google Sheet stays the place to edit them.
 */
function fileFor(accessKey: string) {
  // The key becomes a filename, so it is checked here and not left to callers
  if (!isValidAccessKey(accessKey)) {
    throw new Error("Invalid access key");
  }

  const dir =
    process.env.INVOICE_DATA_DIR ??
    path.join(process.cwd(), "data", "invoices");

  return path.join(dir, `${accessKey}.hours.json`);
}

export class TooManyWorkEntriesError extends Error {
  constructor() {
    super(`Only ${MAX_WORK_ENTRIES_PER_KEY} worked entries can be kept.`);
    this.name = "TooManyWorkEntriesError";
  }
}

export async function readWorkHours(accessKey: string): Promise<WorkHours> {
  let raw: string;

  try {
    raw = await readFile(fileFor(accessKey), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { entries: [], goals: {}, syncedAt: null };
    }

    throw error;
  }

  const parsed = workHoursSchema.safeParse(JSON.parse(raw));

  if (!parsed.success) {
    Sentry.captureException(parsed.error);

    // Refuse to continue: writing from an empty start would erase the hours
    throw new Error("The worked hours on the server could not be read.");
  }

  return parsed.data;
}

/** Serializes read-modify-write per access key within this process. */
const writeQueues = new Map<string, Promise<unknown>>();

function update(
  accessKey: string,
  change: (current: WorkHours) => WorkHours,
): Promise<WorkHours> {
  const task = async () => {
    const next = change(await readWorkHours(accessKey));
    const target = fileFor(accessKey);
    const temporary = `${target}.${randomUUID()}.tmp`;

    // Written aside and renamed, so a crash cannot leave half a file
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(temporary, JSON.stringify(next), "utf8");
    await rename(temporary, target);

    return next;
  };
  const previous = writeQueues.get(accessKey) ?? Promise.resolve();
  const result = previous.then(task, task);

  writeQueues.set(
    accessKey,
    result.catch(() => undefined),
  );

  return result;
}

export async function syncWorkEntries(accessKey: string, entries: WorkEntry[]) {
  return update(accessKey, (current) => {
    const merged = mergeEntries(current.entries, entries);

    if (merged.length > MAX_WORK_ENTRIES_PER_KEY) {
      throw new TooManyWorkEntriesError();
    }

    return {
      ...current,
      entries: merged,
      syncedAt: new Date().toISOString(),
    };
  });
}

export class SuspiciousSheetError extends Error {
  constructor() {
    super(
      "The sheet holds less than half of the stored entries. Nothing was changed.",
    );
    this.name = "SuspiciousSheetError";
  }
}

/**
 * Makes the stored entries the same as the whole sheet. A sheet that has
 * suddenly lost most of its rows is refused: more likely a failed read or a
 * deleted tab than a correction.
 */
export async function syncWholeSheet(accessKey: string, rows: string) {
  const { entries, unreadable } = parseSheetRows(rows);

  if (entries.length > MAX_WORK_ENTRIES_PER_KEY) {
    throw new TooManyWorkEntriesError();
  }

  return update(accessKey, (current) => {
    if (entries.length === 0 || entries.length * 2 < current.entries.length) {
      throw new SuspiciousSheetError();
    }

    return {
      ...current,
      entries: mergeEntries([], entries),
      skipped: unreadable.slice(0, 20).map((row) => row.slice(0, 200)),
      syncedAt: new Date().toISOString(),
    };
  });
}

export async function setWeeklyGoal(
  accessKey: string,
  month: string,
  goal: WeeklyGoal,
) {
  return update(accessKey, (current) => ({
    ...current,
    goals: { ...current.goals, [month]: goal },
  }));
}
