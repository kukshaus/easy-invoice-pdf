import { workEntriesSchema } from "@/app/schema/work-hours";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import { isValidAccessKey } from "@/lib/invoice-access-key";
import {
  SuspiciousSheetError,
  syncWholeSheet,
  syncWorkEntries,
  TooManyWorkEntriesError,
} from "@/lib/work-hours-store";
import * as Sentry from "@sentry/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

/**
 * Takes over worked entries from the Google Sheet: either `entries` from the
 * MCP server in `src/mcp`, or `sheet`, all rows of all months as
 * tab-separated text, from scripts/sheet-sync.gs. Same access key as
 * /api/saved-invoices, as a Bearer token.
 */
export const dynamic = "force-dynamic";

const bodySchema = z.union([
  z.object({ entries: workEntriesSchema }),
  z.object({ sheet: z.string().min(1).max(5_000_000) }),
]);

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  if (
    !checkInMemoryRateLimit({
      identifier: `api:work-hours:${ip}`,
      limit: 120,
      windowMs: 60 * 60 * 1000,
    }).success
  ) {
    return json({ error: "Too many requests." }, 429);
  }

  const accessKey = /^Bearer (\S+)$/.exec(
    req.headers.get("authorization") ?? "",
  )?.[1];

  if (!isValidAccessKey(accessKey)) {
    return json({ error: "Missing or invalid access key." }, 401);
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return json(
      {
        error: "These entries could not be validated.",
        issues: parsed.error.issues.slice(0, 20).map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400,
    );
  }

  try {
    if ("sheet" in parsed.data) {
      const { entries, skipped } = await syncWholeSheet(
        accessKey,
        parsed.data.sheet,
      );

      return json({ stored: entries.length, total: entries.length, skipped });
    }

    const { entries } = await syncWorkEntries(accessKey, parsed.data.entries);

    return json({ stored: parsed.data.entries.length, total: entries.length });
  } catch (error) {
    if (error instanceof TooManyWorkEntriesError) {
      return json({ error: error.message }, 413);
    }

    if (error instanceof SuspiciousSheetError) {
      return json({ error: error.message }, 409);
    }

    Sentry.captureException(error);

    return json({ error: "Could not write the worked hours." }, 500);
  }
}
