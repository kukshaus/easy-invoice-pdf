import { z } from "zod";
import { invoiceSchema } from ".";

export const SAVED_INVOICES_LOCAL_STORAGE_KEY =
  "EASY_INVOICE_PDF_SAVED_INVOICES";

/**
 * How many versions are kept per invoice.
 *
 * Invoices can embed a base64 logo, so an unbounded history would exhaust the
 * ~5MB localStorage quota quickly. Oldest versions are dropped first.
 */
export const MAX_VERSIONS_PER_INVOICE = 10;

/**
 * A single saved snapshot of an invoice.
 *
 * `version` counts up from 1 and is never reused, so it stays stable in the UI
 * even after older versions are trimmed.
 */
export const savedInvoiceVersionSchema = z.object({
  version: z.number().int().positive(),
  savedAt: z.string(),
  data: invoiceSchema,
});

/**
 * An invoice in the user's saved list, together with its version history.
 *
 * Versions are ordered oldest first, so the last entry is always the current
 * one.
 */
/**
 * Where an invoice stands with the client. "Overdue" is not stored: it is an
 * open invoice whose due date has passed, so it is derived when read.
 */
export const PAYMENT_STATES = ["draft", "open", "paid"] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

/** How many payment-state changes are kept per invoice, newest last. */
export const MAX_PAYMENT_EVENTS_PER_INVOICE = 30;

export const paymentEventSchema = z.object({
  at: z.string(),
  state: z.enum(PAYMENT_STATES),
});

export const savedInvoiceSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  versions: z.array(savedInvoiceVersionSchema).min(1),
  /**
   * Missing on invoices saved before payment tracking existed. Those were
   * issued to a client, so they read as "open" rather than "draft".
   */
  paymentState: z.enum(PAYMENT_STATES).optional(),
  /** YYYY-MM-DD the money arrived; only set while the state is "paid". */
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  paymentEvents: z.array(paymentEventSchema).optional(),
});

export const savedInvoicesSchema = z.array(savedInvoiceSchema);

export type SavedInvoiceVersion = z.infer<typeof savedInvoiceVersionSchema>;
export type SavedInvoice = z.infer<typeof savedInvoiceSchema>;
