import {
  MAX_TIMESHEET_RECORDS_PER_KEY,
  timesheetRecordsSchema,
  type TimesheetRecord,
  type TimesheetRecordInput,
} from "@/app/schema/timesheet-record";
import { isValidAccessKey } from "@/lib/invoice-access-key";
import * as Sentry from "@sentry/nextjs";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * The log of sent timesheets lives next to the invoices: one JSON file per
 * access key, `<key>.timesheets.json`, in the same data directory. It is a
 * separate file so that nothing here can damage the stored invoices.
 */
function fileFor(accessKey: string) {
  // The key becomes a filename, so it is checked here and not left to callers
  if (!isValidAccessKey(accessKey)) {
    throw new Error("Invalid access key");
  }

  const dir =
    process.env.INVOICE_DATA_DIR ??
    path.join(process.cwd(), "data", "invoices");

  return path.join(dir, `${accessKey}.timesheets.json`);
}

export class TimesheetRecordNotFoundError extends Error {
  constructor() {
    super("That timesheet entry no longer exists.");
    this.name = "TimesheetRecordNotFoundError";
  }
}

export class TooManyTimesheetRecordsError extends Error {
  constructor() {
    super(
      `You have reached the limit of ${MAX_TIMESHEET_RECORDS_PER_KEY} timesheet entries. Delete one to add another.`,
    );
    this.name = "TooManyTimesheetRecordsError";
  }
}

async function readAll(accessKey: string): Promise<TimesheetRecord[]> {
  let raw: string;

  try {
    raw = await readFile(fileFor(accessKey), "utf8");
  } catch (error) {
    // A key with nothing logged yet simply has no file
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }

    throw error;
  }

  const parsed = timesheetRecordsSchema.safeParse(JSON.parse(raw));

  if (!parsed.success) {
    Sentry.captureException(parsed.error);

    // Refuse to continue: writing from an empty list would erase the log
    throw new Error("The timesheet log on the server could not be read.");
  }

  return parsed.data;
}

/** Written to a temporary file and renamed, so a crash cannot leave half a file. */
async function writeAll(accessKey: string, records: TimesheetRecord[]) {
  const target = fileFor(accessKey);

  await mkdir(path.dirname(target), { recursive: true });

  const temporary = `${target}.${randomUUID()}.tmp`;

  await writeFile(temporary, JSON.stringify(records), "utf8");
  await rename(temporary, target);
}

/** Serializes read-modify-write per access key within this process. */
const writeQueues = new Map<string, Promise<unknown>>();

function enqueue<T>(accessKey: string, task: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(accessKey) ?? Promise.resolve();
  const next = previous.then(task, task);

  writeQueues.set(
    accessKey,
    next.catch(() => undefined),
  );

  return next;
}

export async function listTimesheetRecords(accessKey: string) {
  return readAll(accessKey);
}

/** Adds an entry, or replaces the fields of the entry with `id`. */
export async function saveTimesheetRecord(
  accessKey: string,
  input: TimesheetRecordInput,
  id?: string,
): Promise<TimesheetRecord> {
  return enqueue(accessKey, async () => {
    const records = await readAll(accessKey);
    const now = new Date().toISOString();

    if (id) {
      const index = records.findIndex((record) => record.id === id);

      if (index === -1) {
        throw new TimesheetRecordNotFoundError();
      }

      const updated: TimesheetRecord = {
        ...input,
        id,
        createdAt: records[index].createdAt,
        updatedAt: now,
        // The PDF belongs to the entry, not to the form
        fileName: records[index].fileName,
        fileHash: records[index].fileHash,
      };

      records[index] = updated;
      await writeAll(accessKey, records);

      return updated;
    }

    if (records.length >= MAX_TIMESHEET_RECORDS_PER_KEY) {
      throw new TooManyTimesheetRecordsError();
    }

    const created: TimesheetRecord = {
      ...input,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };

    await writeAll(accessKey, [...records, created]);

    return created;
  });
}

/**
 * PDFs sit in `<key>.timesheets/<entry id>.pdf`. The id is generated here and
 * checked again before it is used in a path.
 */
const ENTRY_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function pdfPathFor(accessKey: string, id: string) {
  if (!ENTRY_ID.test(id)) {
    throw new TimesheetRecordNotFoundError();
  }

  return path.join(fileFor(accessKey).replace(/\.json$/, ""), `${id}.pdf`);
}

export class DuplicateTimesheetFileError extends Error {
  constructor(public readonly existing: TimesheetRecord) {
    super("This PDF is already logged.");
    this.name = "DuplicateTimesheetFileError";
  }
}

/** Logs a dropped PDF: keeps the file and adds the entry that describes it. */
export async function saveTimesheetFile(
  accessKey: string,
  input: TimesheetRecordInput,
  file: { name: string; bytes: Buffer },
): Promise<TimesheetRecord> {
  const fileHash = createHash("sha256").update(file.bytes).digest("hex");

  return enqueue(accessKey, async () => {
    const records = await readAll(accessKey);
    const existing = records.find((record) => record.fileHash === fileHash);

    if (existing) {
      throw new DuplicateTimesheetFileError(existing);
    }

    if (records.length >= MAX_TIMESHEET_RECORDS_PER_KEY) {
      throw new TooManyTimesheetRecordsError();
    }

    const now = new Date().toISOString();
    const created: TimesheetRecord = {
      ...input,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      fileName: file.name,
      fileHash,
    };
    const target = pdfPathFor(accessKey, created.id);

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.bytes);
    await writeAll(accessKey, [...records, created]);

    return created;
  });
}

/** The stored PDF of an entry, or null when the entry has none. */
export async function readTimesheetFile(accessKey: string, id: string) {
  const record = (await readAll(accessKey)).find((entry) => entry.id === id);

  if (!record?.fileName) {
    return null;
  }

  try {
    return {
      name: record.fileName,
      bytes: await readFile(pdfPathFor(accessKey, id)),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

export async function removeTimesheetRecord(accessKey: string, id: string) {
  return enqueue(accessKey, async () => {
    const records = await readAll(accessKey);
    const record = records.find((entry) => entry.id === id);

    await writeAll(
      accessKey,
      records.filter((entry) => entry.id !== id),
    );

    if (record?.fileName) {
      await rm(pdfPathFor(accessKey, id), { force: true });
    }
  });
}
