import {
  MAX_TIMESHEET_FILE_BYTES,
  timesheetRecordInputSchema,
} from "@/app/schema/timesheet-record";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import {
  generateAccessKey,
  readAccessKey,
  writeAccessKey,
} from "@/lib/invoice-access-key";
import { cleanFileName } from "@/lib/timesheet-pdf-read";
import {
  DuplicateTimesheetFileError,
  saveTimesheetFile,
  TooManyTimesheetRecordsError,
} from "@/lib/timesheet-store";
import * as Sentry from "@sentry/nextjs";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Takes a timesheet PDF dropped on the Timesheets page, together with the
 * entry the browser read from it. The file is stored as it is and is never
 * parsed on the server.
 */
export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** The access key is a cookie, so only the app's own pages may post here. */
function isSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");

  if (!origin || !host) {
    return false;
  }

  try {
    return new URL(origin).host === host.split(",")[0].trim();
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) {
    return json({ error: "This request did not come from the app." }, 403);
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  if (
    !checkInMemoryRateLimit({
      identifier: `timesheet-files:${ip}`,
      limit: 60,
      windowMs: 60 * 60 * 1000,
    }).success
  ) {
    return json({ error: "Too many uploads. Please try again later." }, 429);
  }

  // Refuse an oversized body before reading it
  if (
    Number(req.headers.get("content-length") ?? 0) >
    MAX_TIMESHEET_FILE_BYTES + 100_000
  ) {
    return json({ error: "That PDF is larger than 3 MB." }, 413);
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const fields = form?.get("record");

  if (!(file instanceof File) || typeof fields !== "string") {
    return json({ error: "No PDF was received." }, 400);
  }

  if (file.size > MAX_TIMESHEET_FILE_BYTES) {
    return json({ error: "That PDF is larger than 3 MB." }, 413);
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return json({ error: "That file is not a PDF." }, 400);
  }

  let record: unknown;

  try {
    record = JSON.parse(fields);
  } catch {
    record = null;
  }

  const parsed = timesheetRecordInputSchema.safeParse(record);

  if (!parsed.success) {
    return json({ error: "The timesheet entry could not be read." }, 400);
  }

  // As with invoices, a key is only minted when something is actually stored
  let accessKey = readAccessKey();
  const isNewKey = !accessKey;

  if (!accessKey) {
    accessKey = generateAccessKey();
  }

  try {
    const saved = await saveTimesheetFile(accessKey, parsed.data, {
      name: cleanFileName(file.name),
      bytes,
    });

    if (isNewKey) {
      writeAccessKey(accessKey);
    }

    return json({ record: saved });
  } catch (error) {
    if (error instanceof DuplicateTimesheetFileError) {
      return json({ error: error.message, duplicate: true }, 409);
    }

    if (error instanceof TooManyTimesheetRecordsError) {
      return json({ error: error.message }, 413);
    }

    Sentry.captureException(error);

    return json({ error: "Could not store the timesheet." }, 500);
  }
}
