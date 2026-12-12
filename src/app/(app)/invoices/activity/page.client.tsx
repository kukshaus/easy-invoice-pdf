"use client";

import { Button } from "@/components/ui/button";
import {
  AUDIT_KINDS,
  auditTrail,
  type AuditEntry,
  type AuditKind,
} from "@/lib/invoice-workflow";
import { cn } from "@/lib/utils";
import { Download, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { AUDIT_DOT, timeLabel } from "../components/history-list";
import { EmptyCard, PageHeader } from "../components/page-header";
import { useInvoiceBook } from "../use-invoice-book";

function cell(value: string) {
  // A leading =, +, - or @ would run as a formula in a spreadsheet
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;

  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(entries: AuditEntry[], today: string) {
  const lines = [
    ["When", "Invoice", "Client", "Type", "What happened", "Detail"],
    ...entries.map((entry) => [
      entry.at,
      entry.number,
      entry.buyer,
      entry.kind,
      entry.title,
      entry.detail,
    ]),
  ].map((line) => line.map(cell).join(","));
  // The BOM makes Excel read the file as UTF-8
  const blob = new Blob([`﻿${lines.join("\r\n")}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `invoice-audit-trail-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Audit trail: every save, status change, approval and payment across all
 * invoices, newest first.
 */
export function ActivityPageClient() {
  const book = useInvoiceBook();
  const [kind, setKind] = useState<AuditKind | null>(null);
  const [text, setText] = useState("");

  const entries = useMemo(() => auditTrail(book.invoices), [book.invoices]);
  const shown = useMemo(() => {
    const term = text.trim().toLowerCase();

    return entries.filter(
      (entry) =>
        (!kind || entry.kind === kind) &&
        (!term ||
          [entry.number, entry.buyer, entry.title, entry.detail]
            .join(" ")
            .toLowerCase()
            .includes(term)),
    );
  }, [entries, kind, text]);

  if (book.isLoading) {
    return null;
  }

  const count = (value: AuditKind) =>
    entries.filter((entry) => entry.kind === value).length;

  return (
    <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
      <PageHeader
        title="Audit trail"
        subtitle={`${`${entries.length} ${entries.length === 1 ? "entry" : "entries"}`} · every save, status change, approval and payment`}
      >
        {entries.length > 0 ? (
          <Button
            _variant="outline"
            className="h-10 rounded-[12px]"
            onClick={() => downloadCsv(shown, book.today)}
          >
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
        ) : null}
      </PageHeader>

      {book.loadError ? (
        <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
          {book.loadError}
        </p>
      ) : null}

      {entries.length === 0 ? (
        <EmptyCard
          title="No history yet"
          text="Saving an invoice, changing its status, recording an approval or a payment adds an entry here."
        />
      ) : (
        <section className="card mt-5 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[null, ...AUDIT_KINDS].map((value) => (
                <button
                  key={value ?? "all"}
                  type="button"
                  aria-pressed={kind === value}
                  onClick={() => setKind(value)}
                  className={cn(
                    "focus-ring h-8 rounded-full px-3 text-[12.5px] font-semibold transition-colors",
                    kind === value
                      ? "bg-rail text-white"
                      : "bg-surface text-ink-muted hover:bg-surface-strong",
                  )}
                >
                  {value ?? "All"}{" "}
                  <span className="tabular font-medium opacity-70">
                    {value ? count(value) : entries.length}
                  </span>
                </button>
              ))}
            </div>
            <label className="relative ml-auto w-full sm:w-[280px]">
              <span className="sr-only">Search the audit trail</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
              <input
                type="search"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Invoice, client or event"
                className="focus-ring h-10 w-full rounded-[12px] border border-line bg-white pl-9 pr-3 text-[13.5px] text-ink placeholder:text-ink-faint"
              />
            </label>
          </div>

          {shown.length === 0 ? (
            <p className="mt-6 text-[13.5px] text-ink-soft">
              No entries match that filter.
            </p>
          ) : (
            <ol className="mt-4 divide-y divide-line-soft">
              {shown.map((entry) => (
                <li
                  key={entry.id}
                  data-kind={entry.kind}
                  className="grid gap-x-4 gap-y-0.5 py-2.5 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)_minmax(0,220px)]"
                >
                  <span className="tabular text-[12.5px] text-ink-soft">
                    {timeLabel(entry.at)}
                  </span>
                  <span className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full",
                        AUDIT_DOT[entry.kind],
                      )}
                    />
                    <span className="min-w-0">
                      <span className="font-medium text-ink">
                        {entry.title}
                      </span>
                      {entry.detail ? (
                        <span className="text-ink-soft"> · {entry.detail}</span>
                      ) : null}
                    </span>
                  </span>
                  <span className="min-w-0 truncate text-ink-muted sm:text-right">
                    <span className="tabular font-semibold">
                      {entry.number || "Untitled"}
                    </span>
                    {entry.buyer ? ` · ${entry.buyer}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
