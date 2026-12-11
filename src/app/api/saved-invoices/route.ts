import { invoiceSchema } from "@/app/schema";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import { isValidAccessKey } from "@/lib/invoice-access-key";
import {
  InvoiceTooLargeError,
  listStoredInvoices,
  TooManyInvoicesError,
} from "@/lib/invoice-store";
import { saveInvoiceForKey } from "@/lib/saved-invoice-service";
import * as Sentry from "@sentry/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

/**
 * HTTP access to saved invoices for tools that cannot use the browser cookie,
 * such as the MCP server in `src/mcp`.
 *
 * The access key travels as `Authorization: Bearer inv_<32 hex>`. It grants
 * exactly what the cookie grants in the UI: the invoices stored under that key
 * and nothing else.
 */
export const dynamic = "force-dynamic";

const saveBodySchema = z.object({
  invoice: invoiceSchema,
  forceNew: z.boolean().optional().default(false),
});

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function accessKeyFrom(req: NextRequest) {
  const header = req.headers.get("authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

  return isValidAccessKey(key) ? key : null;
}

function isRateLimited(req: NextRequest, kind: "read" | "write") {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  return !checkInMemoryRateLimit({
    identifier: `api:${kind}:${ip}`,
    limit: kind === "read" ? 600 : 120,
    windowMs: 60 * 60 * 1000,
  }).success;
}

export async function GET(req: NextRequest) {
  if (isRateLimited(req, "read")) {
    return json({ error: "Too many requests." }, 429);
  }

  const accessKey = accessKeyFrom(req);

  if (!accessKey) {
    return json({ error: "Missing or invalid access key." }, 401);
  }

  try {
    return json({ invoices: await listStoredInvoices(accessKey) });
  } catch (error) {
    Sentry.captureException(error);

    return json({ error: "Could not read invoice storage." }, 500);
  }
}

export async function POST(req: NextRequest) {
  if (isRateLimited(req, "write")) {
    return json({ error: "Too many requests." }, 429);
  }

  const accessKey = accessKeyFrom(req);

  if (!accessKey) {
    return json({ error: "Missing or invalid access key." }, 401);
  }

  const parsed = saveBodySchema.safeParse(await req.json().catch(() => null));

  if (!parsed.success) {
    return json(
      {
        error: "This invoice could not be validated.",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400,
    );
  }

  try {
    const saved = await saveInvoiceForKey(accessKey, parsed.data.invoice, {
      forceNew: parsed.data.forceNew,
    });

    return json(saved);
  } catch (error) {
    if (
      error instanceof InvoiceTooLargeError ||
      error instanceof TooManyInvoicesError
    ) {
      return json({ error: error.message }, 413);
    }

    Sentry.captureException(error);

    return json({ error: "Could not write invoice storage." }, 500);
  }
}
