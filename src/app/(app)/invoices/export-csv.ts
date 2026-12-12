import type { LedgerRow } from "@/lib/invoice-ledger";

const HEADER = [
  "Invoice",
  "Client",
  "Issued",
  "Due",
  "Amount",
  "Currency",
  "Status",
  "Paid on",
  "Hours",
];

/**
 * Quotes every cell. A cell that would start a formula in a spreadsheet
 * (=, +, -, @) gets a leading apostrophe, since client names are free text.
 */
function cell(value: string | number) {
  const text = String(value);
  const safe =
    /^[=+\-@]/.test(text) && typeof value !== "number" ? `'${text}` : text;

  return `"${safe.replace(/"/g, '""')}"`;
}

export function ledgerToCsv(rows: LedgerRow[]) {
  const lines = rows.map((row) =>
    [
      row.number,
      row.buyer,
      row.issued,
      row.due,
      (row.cents / 100).toFixed(2),
      row.currency,
      row.status,
      row.paidOn ?? "",
      row.hours ? row.hours.toFixed(2) : "",
    ]
      .map(cell)
      .join(","),
  );

  return [HEADER.map(cell).join(","), ...lines].join("\r\n");
}

/** Downloads the rows currently shown in the table, for the books or the tax adviser. */
export function downloadLedgerCsv(rows: LedgerRow[], today: string) {
  // The BOM makes Excel read the file as UTF-8
  const blob = new Blob([`﻿${ledgerToCsv(rows)}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `invoices-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
