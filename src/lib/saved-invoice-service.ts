import { type InvoiceData } from "@/app/schema";
import {
  MAX_PAYMENT_EVENTS_PER_INVOICE,
  MAX_VERSIONS_PER_INVOICE,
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

/**
 * Records where an invoice stands with the client. Each change is appended to
 * the invoice's payment events, so the dashboard can show when it was sent and
 * paid. The paid date only exists while the invoice is paid.
 */
export async function setPaymentStateForKey(
  accessKey: string,
  id: string,
  state: PaymentState,
  paidOn?: string,
): Promise<SavedInvoice> {
  const invoices = await listStoredInvoices(accessKey);
  const existing = invoices.find((invoice) => invoice.id === id);

  if (!existing) {
    throw new InvoiceNotFoundError();
  }

  const now = new Date().toISOString();

  const updated: SavedInvoice = {
    ...existing,
    updatedAt: now,
    paymentState: state,
    paidOn: state === "paid" ? (paidOn ?? now.slice(0, 10)) : undefined,
    paymentEvents: [
      ...(existing.paymentEvents ?? []),
      { at: now, state },
    ].slice(-MAX_PAYMENT_EVENTS_PER_INVOICE),
  };

  await putStoredInvoice(accessKey, updated);

  return updated;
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
