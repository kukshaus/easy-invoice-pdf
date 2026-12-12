"use client";

import type { InvoiceData } from "@/app/schema";
import type { PaymentState, SavedInvoice } from "@/app/schema/saved-invoice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LEDGER_STATUSES,
  type LedgerQuery,
  type LedgerRow,
  type LedgerSort,
  type LedgerStatus,
} from "@/lib/invoice-ledger";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  MoreHorizontal,
  Pencil,
  PencilLine,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Fragment, useState } from "react";
import { dayLabel, money, plural } from "../format";
import { STATUS_STYLE, StatusChip } from "./status-chip";

const SORTS: { value: LedgerSort; label: string }[] = [
  { value: "due", label: "What to chase first" },
  { value: "issued", label: "Newest issued" },
  { value: "amount", label: "Largest amount" },
  { value: "number", label: "Invoice number" },
  { value: "updated", label: "Last changed" },
];

const STATE_LABEL: Record<PaymentState, string> = {
  draft: "Marked as draft",
  open: "Marked as sent",
  paid: "Marked as paid",
};

function statusDetail(row: LedgerRow) {
  if (row.status === "Overdue") {
    return `${row.daysOverdue} d`;
  }

  if (row.status === "Paid" && row.paidOn) {
    return dayLabel(row.paidOn, { year: false });
  }

  if (row.status === "Open") {
    return row.daysLeft === 0 ? "due today" : `${row.daysLeft} d left`;
  }

  return undefined;
}

export function InvoiceTable({
  rows,
  allRows,
  invoices,
  query,
  onQueryChange,
  scopeLabel,
  onClearScope,
  busyId,
  onOpen,
  onMarkPaid,
  onSetState,
  onDelete,
}: {
  /** Rows after the query is applied. */
  rows: LedgerRow[];
  /** Every row in the shown currency, for the status counts. */
  allRows: LedgerRow[];
  invoices: Map<string, SavedInvoice>;
  query: LedgerQuery;
  onQueryChange: (query: LedgerQuery) => void;
  scopeLabel: string | null;
  onClearScope: () => void;
  busyId: string | null;
  onOpen: (data: InvoiceData, label: string) => void;
  onMarkPaid: (row: LedgerRow) => void;
  onSetState: (row: LedgerRow, state: Exclude<PaymentState, "paid">) => void;
  onDelete: (row: LedgerRow) => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const counts = LEDGER_STATUSES.map((status) => ({
    status,
    count: allRows.filter((row) => row.status === status).length,
  }));

  const shownCents = rows.reduce((sum, row) => sum + row.cents, 0);
  const currency = rows[0]?.currency ?? allRows[0]?.currency ?? "USD";

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold text-ink">All invoices</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            {plural(rows.length, "invoice")} shown ·{" "}
            <span className="tabular">{money(shownCents, currency)}</span>
          </p>
        </div>

        <label className="relative w-full sm:w-[260px]">
          <span className="sr-only">Search invoices</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
          <input
            value={query.text}
            onChange={(event) =>
              onQueryChange({ ...query, text: event.target.value })
            }
            placeholder="Number, client or amount"
            className="focus-ring h-[38px] w-full rounded-[11px] border border-line bg-white pl-9 pr-3 text-[13.5px] text-ink placeholder:text-ink-faint"
          />
        </label>

        <label className="flex items-center gap-2 text-[12.5px] text-ink-soft">
          Sort
          <select
            value={query.sort}
            onChange={(event) =>
              onQueryChange({
                ...query,
                sort: event.target.value as LedgerSort,
              })
            }
            className="focus-ring h-[38px] rounded-[11px] border border-line bg-white px-2.5 text-[13.5px] font-medium text-ink"
          >
            {SORTS.map((sort) => (
              <option key={sort.value} value={sort.value}>
                {sort.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div
        role="group"
        aria-label="Filter by status"
        className="flex flex-wrap items-center gap-2 border-t border-line-soft px-4 py-3 sm:px-5"
      >
        <FilterPill
          label="All"
          count={allRows.length}
          isActive={query.status === null}
          onClick={() => onQueryChange({ ...query, status: null })}
        />
        {counts.map(({ status, count }) => (
          <FilterPill
            key={status}
            label={status}
            count={count}
            dot={STATUS_STYLE[status].dot}
            isActive={query.status === status}
            onClick={() =>
              onQueryChange({
                ...query,
                status: query.status === status ? null : status,
              })
            }
          />
        ))}
        {scopeLabel ? (
          <button
            type="button"
            onClick={onClearScope}
            className="focus-ring ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-50 px-3 text-[12.5px] font-semibold text-brand-600 hover:bg-brand-100"
          >
            {scopeLabel}
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Clear this filter</span>
          </button>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="border-t border-line-soft p-10 text-center text-[13.5px] text-ink-soft">
          No invoices match these filters.
        </p>
      ) : (
        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full min-w-[820px] border-collapse text-left text-[13.5px]">
            <thead className="bg-surface text-[12px] text-ink-soft">
              <tr>
                <th className="w-9 py-2.5 pl-4" />
                <th className="px-3 py-2.5 font-semibold">Invoice</th>
                <th className="px-3 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 font-semibold">Issued</th>
                <th className="px-3 py-2.5 font-semibold">Due</th>
                <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const invoice = invoices.get(row.id);
                const isExpanded = expandedId === row.id;
                const isBusy = busyId === row.id;
                const latest = invoice?.versions[invoice.versions.length - 1];

                return (
                  <Fragment key={row.id}>
                    <tr
                      className={cn(
                        "border-t border-line-soft transition-colors hover:bg-surface",
                        isBusy && "opacity-60",
                      )}
                    >
                      <td className="py-3 pl-4 align-middle">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isExpanded ? null : row.id)
                          }
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? `Hide the history of ${row.number}`
                              : `Show the history of ${row.number}`
                          }
                          className="focus-ring grid h-7 w-7 place-items-center rounded-[8px] text-ink-soft hover:bg-surface-strong hover:text-ink"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-semibold text-ink">
                        {row.number || "Untitled"}
                        {row.versionCount > 1 ? (
                          <span className="ml-2 rounded-full bg-surface-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft">
                            v{row.version}
                          </span>
                        ) : null}
                      </td>
                      <td className="max-w-[220px] truncate px-3 py-3 text-ink-muted">
                        {row.buyer || "—"}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-3 text-ink-soft">
                        {dayLabel(row.issued)}
                      </td>
                      <td
                        className={cn(
                          "tabular whitespace-nowrap px-3 py-3",
                          row.status === "Overdue"
                            ? "font-semibold text-warn"
                            : "text-ink-soft",
                        )}
                      >
                        {dayLabel(row.due)}
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-3 text-right font-semibold text-ink">
                        {money(row.cents, row.currency)}
                      </td>
                      <td className="px-3 py-3">
                        <StatusChip
                          status={row.status}
                          detail={statusDetail(row)}
                          size="sm"
                        />
                      </td>
                      <td className="py-3 pl-3 pr-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {row.status === "Paid" || !latest ? null : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                row.status === "Draft"
                                  ? onSetState(row, "open")
                                  : onMarkPaid(row)
                              }
                              className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-line bg-white px-2.5 text-[12.5px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand-600 disabled:cursor-not-allowed"
                            >
                              {row.status === "Draft" ? (
                                <>
                                  <Send className="h-3.5 w-3.5" /> Mark sent
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark
                                  paid
                                </>
                              )}
                            </button>
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                aria-label={`More actions for ${row.number || "this invoice"}`}
                                className="focus-ring grid h-8 w-8 place-items-center rounded-[10px] border border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              {latest ? (
                                <DropdownMenuItem
                                  onSelect={() =>
                                    onOpen(latest.data, row.number)
                                  }
                                >
                                  <Pencil className="mr-2 h-4 w-4" /> Open in
                                  editor
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuSeparator />
                              {row.status === "Paid" ? null : (
                                <DropdownMenuItem
                                  onSelect={() => onMarkPaid(row)}
                                >
                                  <CheckCircle2 className="mr-2 h-4 w-4" /> Mark
                                  as paid
                                </DropdownMenuItem>
                              )}
                              {row.status === "Draft" ||
                              row.status === "Paid" ? (
                                <DropdownMenuItem
                                  onSelect={() => onSetState(row, "open")}
                                >
                                  <Send className="mr-2 h-4 w-4" />{" "}
                                  {row.status === "Paid"
                                    ? "Reopen as unpaid"
                                    : "Mark as sent"}
                                </DropdownMenuItem>
                              ) : null}
                              {row.status === "Draft" ? null : (
                                <DropdownMenuItem
                                  onSelect={() => onSetState(row, "draft")}
                                >
                                  <PencilLine className="mr-2 h-4 w-4" /> Mark
                                  as draft
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => onDelete(row)}
                                className="text-bad focus:text-bad"
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && invoice ? (
                      <tr className="border-t border-line-soft bg-surface/70">
                        <td />
                        <td colSpan={7} className="px-3 py-3">
                          <InvoiceHistory
                            invoice={invoice}
                            label={row.number}
                            onOpen={onOpen}
                          />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FilterPill({
  label,
  count,
  dot,
  isActive,
  onClick,
}: {
  label: LedgerStatus | "All";
  count: number;
  dot?: string;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(
        "focus-ring inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
        isActive
          ? "border-rail bg-rail text-white"
          : "border-line bg-white text-ink-muted hover:border-line-strong",
      )}
    >
      {dot ? <span className={cn("h-2 w-2 rounded-full", dot)} /> : null}
      {label}
      <span
        className={cn("tabular", isActive ? "text-white/70" : "text-ink-faint")}
      >
        {count}
      </span>
    </button>
  );
}

function timeLabel(iso: string) {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Saved versions and payment-state changes of one invoice, newest first. */
function InvoiceHistory({
  invoice,
  label,
  onOpen,
}: {
  invoice: SavedInvoice;
  label: string;
  onOpen: (data: InvoiceData, label: string) => void;
}) {
  const current = invoice.versions[invoice.versions.length - 1].version;

  const events = [
    ...invoice.versions.map((version) => ({
      at: version.savedAt,
      key: `v${version.version}`,
      text:
        version.version === current
          ? `Saved version ${version.version} (current)`
          : `Saved version ${version.version}`,
      restore: version.version === current ? null : version,
    })),
    ...(invoice.paymentEvents ?? []).map((event, index) => ({
      at: event.at,
      key: `p${index}`,
      text: STATE_LABEL[event.state],
      restore: null,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <ol className="space-y-1.5">
      {events.map((event) => (
        <li
          key={event.key}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-muted"
        >
          <History
            className="h-3.5 w-3.5 shrink-0 text-ink-faint"
            aria-hidden="true"
          />
          <span className="font-medium text-ink">{event.text}</span>
          <span className="tabular text-ink-soft">{timeLabel(event.at)}</span>
          {event.restore ? (
            <button
              type="button"
              onClick={() =>
                event.restore &&
                onOpen(event.restore.data, `${label} v${event.restore.version}`)
              }
              className="focus-ring rounded px-1 font-semibold text-brand-600 hover:underline"
            >
              Open this version in the editor
            </button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
