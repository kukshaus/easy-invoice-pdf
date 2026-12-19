import { readAccessKey } from "@/lib/invoice-access-key";
import {
  readTimesheetFile,
  TimesheetRecordNotFoundError,
} from "@/lib/timesheet-store";
import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

/** Downloads the PDF that was dropped for one timesheet entry. */
export const dynamic = "force-dynamic";

function notFound() {
  return NextResponse.json(
    { error: "No PDF is stored for that entry." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return notFound();
  }

  try {
    const file = await readTimesheetFile(accessKey, params.id);

    if (!file) {
      return notFound();
    }

    // Plain ASCII for old clients, the real name in the RFC 5987 form
    const ascii = file.name.replace(/[^\x20-\x7e]/g, "_");

    return new NextResponse(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(file.bytes.length),
        "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, no-store",
        // The file is whatever was uploaded: never let it run as a page
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch (error) {
    if (error instanceof TimesheetRecordNotFoundError) {
      return notFound();
    }

    Sentry.captureException(error);

    return NextResponse.json(
      { error: "Could not read the timesheet." },
      { status: 500 },
    );
  }
}
