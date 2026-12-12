"use server";

import { invoiceSchema, type InvoiceData } from "@/app/schema";
import {
  DIFFERENCE_REASONS,
  PAYMENT_STATES,
  savedInvoicesSchema,
  type SavedInvoice,
} from "@/app/schema/saved-invoice";
import {
  generateAccessKey,
  isValidAccessKey,
  readAccessKey,
  writeAccessKey,
} from "@/lib/invoice-access-key";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import {
  InvoiceTooLargeError,
  listStoredInvoices,
  putStoredInvoice,
  removeStoredInvoice,
  TooManyInvoicesError,
} from "@/lib/invoice-store";
import {
  InvoiceNotFoundError,
  saveInvoiceForKey,
  setApprovalForKey,
  setDifferenceReasonForKey,
  setPaymentStateForKey,
} from "@/lib/saved-invoice-service";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { z } from "zod";

interface ActionResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

const STORAGE_UNAVAILABLE =
  "Could not reach invoice storage on the server. Check that the data directory is writable.";

function toErrorResult(error: unknown): ActionResult<never> {
  if (
    error instanceof InvoiceTooLargeError ||
    error instanceof TooManyInvoicesError
  ) {
    return { ok: false, error: error.message };
  }

  console.error("Saved invoices action failed:", error);
  Sentry.captureException(error);

  return { ok: false, error: STORAGE_UNAVAILABLE };
}

function clientIp() {
  const forwardedFor = headers().get("x-forwarded-for");

  return forwardedFor?.split(",")[0]?.trim() || "127.0.0.1";
}

// Saving is a normal repeated action, so this only exists to stop one client
// hammering the disk
function checkWriteRateLimit() {
  return checkInMemoryRateLimit({
    identifier: clientIp(),
    limit: 120,
    windowMs: 60 * 60 * 1000,
  });
}

/**
 * Returns the caller's invoices, or an empty list when they have never saved
 * anything. Never mints a key: that only happens on an actual save, so simply
 * visiting the page does not create storage.
 */
export async function getInvoicesAction(): Promise<
  ActionResult<{ accessKey: string | null; invoices: SavedInvoice[] }>
> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: true, data: { accessKey: null, invoices: [] } };
  }

  try {
    return {
      ok: true,
      data: { accessKey, invoices: await listStoredInvoices(accessKey) },
    };
  } catch (error) {
    return toErrorResult(error);
  }
}

export async function saveInvoiceAction(
  input: unknown,
  { forceNew = false }: { forceNew?: boolean } = {},
): Promise<
  ActionResult<{ accessKey: string; version: number; created: boolean }>
> {
  const parsed = invoiceSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "This invoice could not be validated." };
  }

  if (!checkWriteRateLimit().success) {
    return { ok: false, error: "Too many saves. Please try again later." };
  }

  // Mint a key on first save so that merely opening the app stores nothing
  let accessKey = readAccessKey();
  const isNewKey = !accessKey;

  if (!accessKey) {
    accessKey = generateAccessKey();
  }

  const data: InvoiceData = parsed.data;

  try {
    const { version, created } = await saveInvoiceForKey(accessKey, data, {
      forceNew,
    });

    if (isNewKey) {
      writeAccessKey(accessKey);
    }

    return { ok: true, data: { accessKey, version, created } };
  } catch (error) {
    return toErrorResult(error);
  }
}

export async function deleteInvoiceAction(
  id: string,
): Promise<ActionResult<null>> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: false, error: "No saved invoices to delete." };
  }

  try {
    await removeStoredInvoice(accessKey, id);

    return { ok: true, data: null };
  } catch (error) {
    return toErrorResult(error);
  }
}

const paymentStateInput = z.object({
  id: z.string().min(1).max(100),
  state: z.enum(PAYMENT_STATES),
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  receivedCents: z.number().int().nonnegative().max(1e15).optional(),
});

/**
 * Marks an invoice as draft, open (sent, waiting for payment) or paid.
 */
export async function setPaymentStateAction(
  input: unknown,
): Promise<ActionResult<{ invoice: SavedInvoice }>> {
  const parsed = paymentStateInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That status change could not be read." };
  }

  const { id, state, paidOn, receivedCents } = parsed.data;

  return changeRecord((accessKey) =>
    setPaymentStateForKey(accessKey, id, state, paidOn, receivedCents),
  );
}

/** Runs one change to a stored invoice for the caller's access key. */
async function changeRecord(
  change: (accessKey: string) => Promise<SavedInvoice>,
): Promise<ActionResult<{ invoice: SavedInvoice }>> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: false, error: "No saved invoices to update." };
  }

  if (!checkWriteRateLimit().success) {
    return { ok: false, error: "Too many changes. Please try again later." };
  }

  try {
    return { ok: true, data: { invoice: await change(accessKey) } };
  } catch (error) {
    if (error instanceof InvoiceNotFoundError) {
      return { ok: false, error: error.message };
    }

    return toErrorResult(error);
  }
}

const approvalInput = z.object({
  id: z.string().min(1).max(100),
  approvedOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
});

/** Records that the client approved an invoice, or withdraws that (null). */
export async function setApprovalAction(
  input: unknown,
): Promise<ActionResult<{ invoice: SavedInvoice }>> {
  const parsed = approvalInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That approval could not be read." };
  }

  const { id, approvedOn } = parsed.data;

  return changeRecord((accessKey) =>
    setApprovalForKey(accessKey, id, approvedOn),
  );
}

const differenceInput = z.object({
  id: z.string().min(1).max(100),
  reason: z.enum(DIFFERENCE_REASONS).nullable(),
});

/** Accepts a payment difference with a reason, or reopens it (null). */
export async function setDifferenceReasonAction(
  input: unknown,
): Promise<ActionResult<{ invoice: SavedInvoice }>> {
  const parsed = differenceInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That change could not be read." };
  }

  const { id, reason } = parsed.data;

  return changeRecord((accessKey) =>
    setDifferenceReasonForKey(accessKey, id, reason),
  );
}

/**
 * Adopts an access key from another device. The format is validated before it
 * is used, since it becomes a filename on the server.
 */
export async function loadAccessKeyAction(
  key: string,
): Promise<ActionResult<{ invoices: SavedInvoice[] }>> {
  if (!isValidAccessKey(key)) {
    return { ok: false, error: "That access key is not valid." };
  }

  try {
    const invoices = await listStoredInvoices(key);

    writeAccessKey(key);

    return { ok: true, data: { invoices } };
  } catch (error) {
    return toErrorResult(error);
  }
}

/**
 * One-time migration of invoices previously kept in localStorage.
 */
export async function importInvoicesAction(
  input: unknown,
): Promise<ActionResult<{ accessKey: string; imported: number }>> {
  const parsed = savedInvoicesSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "Those invoices could not be read." };
  }

  if (!checkWriteRateLimit().success) {
    return { ok: false, error: "Too many saves. Please try again later." };
  }

  let accessKey = readAccessKey();
  const isNewKey = !accessKey;

  if (!accessKey) {
    accessKey = generateAccessKey();
  }

  try {
    const existing = await listStoredInvoices(accessKey);
    const existingIds = new Set(existing.map((invoice) => invoice.id));

    const toImport = parsed.data.filter(
      (invoice) => !existingIds.has(invoice.id),
    );

    for (const invoice of toImport) {
      await putStoredInvoice(accessKey, invoice);
    }

    if (isNewKey) {
      writeAccessKey(accessKey);
    }

    return { ok: true, data: { accessKey, imported: toImport.length } };
  } catch (error) {
    return toErrorResult(error);
  }
}
