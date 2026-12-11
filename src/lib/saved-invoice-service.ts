import { type InvoiceData } from "@/app/schema";
import {
  MAX_VERSIONS_PER_INVOICE,
  type SavedInvoice,
} from "@/app/schema/saved-invoice";
import { listStoredInvoices, putStoredInvoice } from "@/lib/invoice-store";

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
