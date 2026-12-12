import { type InvoiceData } from "@/app/schema";
import {
  MAX_PAYMENT_EVENTS_PER_INVOICE,
  MAX_VERSIONS_PER_INVOICE,
  type DifferenceReason,
  type PaymentEvent,
  type PaymentState,
  type SavedInvoice,
} from "@/app/schema/saved-invoice";
import { listStoredInvoices, putStoredInvoice } from "@/lib/invoice-store";

export class InvoiceNotFoundError extends Error {
  constructor() {
    super("That invoice no longer exists.");
    this.name = "InvoiceNotFoundError";
  }
}

async function updateRecord(
  accessKey: string,
  id: string,
  change: (existing: SavedInvoice) => {
    fields: Partial<SavedInvoice>;
    event: Omit<PaymentEvent, "at" | "state">;
  },
): Promise<SavedInvoice> {
  const invoices = await listStoredInvoices(accessKey);
  const existing = invoices.find((invoice) => invoice.id === id);

  if (!existing) {
    throw new InvoiceNotFoundError();
  }

  const now = new Date().toISOString();
  const { fields, event } = change(existing);
  const merged: SavedInvoice = { ...existing, ...fields, updatedAt: now };

  const updated: SavedInvoice = {
    ...merged,
    paymentEvents: [
      ...(existing.paymentEvents ?? []),
      { at: now, state: merged.paymentState ?? "open", ...event },
    ].slice(-MAX_PAYMENT_EVENTS_PER_INVOICE),
  };

  await putStoredInvoice(accessKey, updated);

  return updated;
}

/**
 * Records where an invoice stands with the client. Each change is appended to
 * the invoice's history. The paid date, the received amount and an accepted
 * difference only exist while the invoice is paid.
 */
export async function setPaymentStateForKey(
  accessKey: string,
  id: string,
  state: PaymentState,
  paidOn?: string,
  receivedCents?: number,
): Promise<SavedInvoice> {
  return updateRecord(accessKey, id, () => ({
    fields: {
      paymentState: state,
      paidOn:
        state === "paid"
          ? (paidOn ?? new Date().toISOString().slice(0, 10))
          : undefined,
      receivedCents: state === "paid" ? receivedCents : undefined,
      differenceReason: undefined,
    },
    event: { action: "status" },
  }));
}

/** Records (or withdraws, with `null`) the client's approval of an invoice. */
export async function setApprovalForKey(
  accessKey: string,
  id: string,
  approvedOn: string | null,
): Promise<SavedInvoice> {
  return updateRecord(accessKey, id, () => ({
    fields: { approvedOn: approvedOn ?? undefined },
    event: approvedOn
      ? { action: "approved", detail: approvedOn }
      : { action: "approval-withdrawn" },
  }));
}

/**
 * Accepts (or reopens, with `null`) the difference between what was invoiced
 * and what arrived.
 */
export async function setDifferenceReasonForKey(
  accessKey: string,
  id: string,
  reason: DifferenceReason | null,
): Promise<SavedInvoice> {
  return updateRecord(accessKey, id, () => ({
    fields: { differenceReason: reason ?? undefined },
    event: reason
      ? { action: "difference-accepted", detail: reason }
      : { action: "difference-reopened" },
  }));
}

export function latestVersion(invoice: SavedInvoice) {
  return invoice.versions[invoice.versions.length - 1];
}

/**
 * Saves an invoice under an access key. Shared by the server action behind
 * the UI and the HTTP API, so both version invoices the same way.
 *
 * The invoice number is the natural key: re-saving the same number adds a
 * version rather than creating a duplicate, unless `forceNew` is set.
 */
export async function saveInvoiceForKey(
  accessKey: string,
  data: InvoiceData,
  { forceNew = false }: { forceNew?: boolean } = {},
): Promise<{ id: string; version: number; created: boolean }> {
  const now = new Date().toISOString();
  const invoices = await listStoredInvoices(accessKey);

  const existing = forceNew
    ? undefined
    : invoices.find(
        (invoice) =>
          latestVersion(invoice).data.invoiceNumberObject?.value ===
          data.invoiceNumberObject?.value,
      );

  const invoice: SavedInvoice = existing
    ? {
        ...existing,
        updatedAt: now,
        versions: [
          ...existing.versions,
          {
            version: latestVersion(existing).version + 1,
            savedAt: now,
            data,
          },
        ].slice(-MAX_VERSIONS_PER_INVOICE),
      }
    : {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        versions: [{ version: 1, savedAt: now, data }],
      };

  await putStoredInvoice(accessKey, invoice);

  return {
    id: invoice.id,
    version: latestVersion(invoice).version,
    created: !existing,
  };
}
