"use client";

import { setDifferenceReasonAction } from "@/actions/saved-invoices-action";
import type { DifferenceReason } from "@/app/schema/saved-invoice";
import { Button } from "@/components/ui/button";
import {
  reconcileAll,
  TOLERANCES,
  type Tolerance,
} from "@/lib/invoice-workflow";
import { cn } from "@/lib/utils";
import { AlertTriangle, Banknote, FileText, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Fact, InvoicePicker } from "../components/invoice-picker";
import { KpiCard } from "../components/kpi-card";
import { CheckIcon, MatchChip } from "../components/match-chip";
import { EmptyCard, PageHeader } from "../components/page-header";
import { dayLabel, money } from "../format";
import { useInvoiceBook } from "../use-invoice-book";

const REASONS: { value: DifferenceReason; label: string }[] = [
  { value: "bank-fee", label: "Bank or transfer fee" },
  { value: "discount", label: "Agreed discount" },
  { value: "written-off", label: "Write it off" },
];

const REASON_LABEL: Record<DifferenceReason, string> = {
  "bank-fee": "bank or transfer fee",
  discount: "agreed discount",
  "written-off": "written off",
};

function signed(cents: number, currency: string) {
  return `${cents > 0 ? "+" : cents < 0 ? "−" : ""}${money(Math.abs(cents), currency)}`;
}

/**
 * Reconciliation: each invoice against what actually arrived. Three checks
 * (lines add up, amount matches, paid on time); a difference stays an
 * exception until it is accepted with a reason.
 */
export function ReconciliationPageClient() {
  const book = useInvoiceBook();
  const { rows, byId, currency } = book;
  const [tolerance, setTolerance] = useState<Tolerance>(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const all = useMemo(
    () =>
      reconcileAll(rows, byId, tolerance).filter(
        ({ status }) => status !== "Draft",
      ),
    [rows, byId, tolerance],
  );

  const selected = all.find(({ row }) => row.id === selectedId) ?? all[0];
  const invoice = selected ? byId.get(selected.row.id) : undefined;

  const totals = useMemo(() => {
    let invoiced = 0;
    let received = 0;
    let openDifference = 0;
    let exceptions = 0;
    let paidCount = 0;

    for (const { row, status, exceptionCount } of all) {
      invoiced += row.cents;
      exceptions += exceptionCount;

      if (row.status === "Paid") {
        paidCount += 1;
        // A paid invoice with no amount recorded counts as paid in full
        received += row.receivedCents ?? row.cents;

        if (status === "Exception" && row.differenceCents) {
          openDifference += row.differenceCents;
        }
      }
    }

    return { invoiced, received, openDifference, exceptions, paidCount };
  }, [all]);

  const save = async (reason: DifferenceReason | null) => {
    if (!selected || isSaving) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await setDifferenceReasonAction({
        id: selected.row.id,
        reason,
      });

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not save that");

        return;
      }

      book.replaceInvoice(result.data.invoice);
      toast.success(
        reason ? "Difference accepted" : "Difference reopened as an exception",
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (book.isLoading) {
    return null;
  }

  const row = selected?.row;
  const items = invoice
    ? invoice.versions[invoice.versions.length - 1].data.items
    : [];
  const amountCheck = selected?.checks.find(({ key }) => key === "amount");
  const steps = row
    ? [
        { label: "Sent", done: true },
        { label: "Approved", done: Boolean(row.approvedOn) },
        { label: "Paid", done: row.status === "Paid" },
        {
          label: "Reconciled",
          done: selected.status === "Matched" || selected.status === "Accepted",
        },
      ]
    : [];

  return (
    <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
      <PageHeader
        title="Reconciliation"
        subtitle="Each invoice checked against the payment that arrived for it."
        currency={currency}
        currencies={book.currencies}
        onCurrencyChange={book.setCurrency}
      >
        <div
          role="group"
          aria-label="Tolerance for payment differences"
          className="flex items-center gap-1 rounded-[12px] border border-line bg-white p-1"
        >
          <span className="px-2 text-[12.5px] text-ink-soft">Tolerance</span>
          {TOLERANCES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === tolerance}
              onClick={() => setTolerance(value)}
              className={cn(
                "focus-ring tabular h-8 rounded-[9px] px-2.5 text-[12.5px] font-semibold",
                value === tolerance
                  ? "bg-rail text-white"
                  : "text-ink-muted hover:bg-surface",
              )}
            >
              {value === 0 ? "Exact" : `±${value} %`}
            </button>
          ))}
        </div>
      </PageHeader>

      {book.loadError ? (
        <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
          {book.loadError}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={FileText}
          tone="accent"
          label="Invoiced"
          value={money(totals.invoiced, currency)}
          rows={[
            { label: "Invoices", value: String(all.length) },
            { label: "Paid", value: String(totals.paidCount) },
          ]}
        />
        <KpiCard
          icon={Banknote}
          tone="green"
          label="Received"
          value={money(totals.received, currency)}
          rows={[
            {
              label: "Still to come",
              value: money(
                all
                  .filter(({ row: r }) => r.status !== "Paid")
                  .reduce((sum, { row: r }) => sum + r.cents, 0),
                currency,
              ),
            },
            {
              label: "Matched or accepted",
              value: String(
                all.filter(
                  ({ status }) => status === "Matched" || status === "Accepted",
                ).length,
              ),
            },
          ]}
        />
        <KpiCard
          icon={Scale}
          tone={totals.openDifference !== 0 ? "amber" : "grey"}
          label="Unexplained difference"
          value={signed(totals.openDifference, currency)}
          rows={[
            {
              label: "Tolerance",
              value: tolerance === 0 ? "Exact" : `±${tolerance} %`,
            },
            {
              label: "Accepted differences",
              value: String(
                all.filter(({ status }) => status === "Accepted").length,
              ),
            },
          ]}
        />
        <KpiCard
          icon={AlertTriangle}
          tone={totals.exceptions > 0 ? "amber" : "grey"}
          label="Open exceptions"
          value={String(totals.exceptions)}
          rows={[
            {
              label: "Invoices affected",
              value: String(
                all.filter(({ status }) => status === "Exception").length,
              ),
            },
            {
              label: "Paid late",
              value: String(all.filter(({ daysLate }) => daysLate > 0).length),
            },
          ]}
          isHighlighted={totals.exceptions > 0}
        />
      </div>

      {!selected || !row ? (
        <EmptyCard
          title="Nothing to reconcile yet"
          text="Sent invoices show up here. When you mark one paid, enter the amount that arrived and it is checked against the invoice."
        />
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          <InvoicePicker
            title="Invoices"
            hint={`${all.length} · exceptions first`}
            items={all.map((entry) => ({
              id: entry.row.id,
              title: entry.row.number || "Untitled",
              subtitle: entry.row.buyer || "No client name",
              amount: money(entry.row.cents, currency),
              badge: <MatchChip status={entry.status} />,
            }))}
            selectedId={row.id}
            onSelect={setSelectedId}
            emptyText="No invoices."
          />

          <section className="card min-w-0 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-[17px] font-semibold text-ink">
                  {row.buyer || "No client name"}
                </h2>
                <p className="tabular text-[12.5px] text-ink-soft">
                  {row.number || "Untitled"}
                </p>
              </div>
              <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
                {steps.map((step, index) => (
                  <li key={step.label} className="flex items-center gap-2">
                    {index > 0 ? (
                      <span className="h-px w-4 bg-line-strong" />
                    ) : null}
                    <span
                      className={cn(
                        "grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold",
                        step.done
                          ? "bg-ok text-white"
                          : "bg-surface-strong text-ink-soft",
                      )}
                    >
                      {step.done ? "✓" : index + 1}
                    </span>
                    <span
                      className={
                        step.done ? "font-semibold text-ink" : "text-ink-soft"
                      }
                    >
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="rounded-[14px] border border-line p-4">
                <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-soft">
                  Invoice
                </h3>
                <ul className="mt-3 space-y-2 text-[13px]">
                  {items.map((item, index) => (
                    <li key={index} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate text-ink-muted">
                        {item.name}
                      </span>
                      <span className="tabular shrink-0 text-ink-soft">
                        {item.amount} {item.unit ?? ""} ×{" "}
                        {money(
                          Math.round(Number(item.netPrice) * 100),
                          currency,
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <dl className="mt-4 space-y-1.5 border-t border-line-soft pt-3 text-[13px]">
                  <div className="flex justify-between">
                    <dt className="text-ink-soft">Lines added up</dt>
                    <dd className="tabular font-semibold text-ink">
                      {money(selected.linesCents, currency)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-ink-soft">Invoice total</dt>
                    <dd className="tabular font-semibold text-ink">
                      {money(row.cents, currency)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-[14px] border border-line p-4">
                <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-soft">
                  Payment
                </h3>
                <dl className="mt-3 grid grid-cols-2 gap-4">
                  <Fact label="Due" value={dayLabel(row.due)} />
                  <Fact
                    label="Received on"
                    value={row.paidOn ? dayLabel(row.paidOn) : "—"}
                  />
                  <Fact
                    label="Amount received"
                    value={
                      row.status !== "Paid"
                        ? "—"
                        : row.receivedCents === null
                          ? "Not recorded"
                          : money(row.receivedCents, currency)
                    }
                  />
                  <Fact
                    label="Difference"
                    value={
                      row.differenceCents === null
                        ? "—"
                        : signed(row.differenceCents, currency)
                    }
                  />
                </dl>
                <p className="mt-4 border-t border-line-soft pt-3 text-[12.5px] text-ink-soft">
                  {tolerance === 0
                    ? "The amount has to match to the cent."
                    : `A difference up to ${money(selected.toleranceCents, currency)} (±${tolerance} %) still matches.`}
                </p>
              </div>
            </div>

            <h3 className="mt-6 text-[13.5px] font-semibold text-ink">
              Checks
            </h3>
            <ul className="mt-2 divide-y divide-line-soft rounded-[14px] border border-line">
              {selected.checks.map((check) => (
                <li
                  key={check.key}
                  data-check={check.key}
                  data-state={check.state}
                  className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]"
                >
                  <CheckIcon state={check.state} />
                  <span className="min-w-0 flex-1 font-medium text-ink">
                    {check.label}
                  </span>
                  <span className="text-right text-ink-soft">
                    {check.detail}
                  </span>
                </li>
              ))}
            </ul>

            {amountCheck?.state === "exception" &&
            row.differenceCents !== null ? (
              <div className="mt-4 rounded-[14px] border border-warn-line bg-warn-tint p-4">
                <p className="text-[13.5px] font-semibold text-[#8a530a]">
                  {money(Math.abs(row.differenceCents), currency)}{" "}
                  {row.differenceCents < 0 ? "less" : "more"} arrived than
                  invoiced.
                </p>
                <p className="mt-1 text-[12.5px] text-[#8a530a]">
                  Chase the client for the rest, or accept the difference with a
                  reason:
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {REASONS.map((reason) => (
                    <Button
                      key={reason.value}
                      _variant="outline"
                      _size="sm"
                      disabled={isSaving}
                      onClick={() => void save(reason.value)}
                    >
                      {reason.label}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            {amountCheck?.state === "accepted" && row.differenceReason ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface p-4">
                <p className="text-[13.5px] text-ink-muted">
                  Difference of{" "}
                  <strong>{signed(row.differenceCents ?? 0, currency)}</strong>{" "}
                  accepted as {REASON_LABEL[row.differenceReason]}.
                </p>
                <Button
                  _variant="outline"
                  _size="sm"
                  disabled={isSaving}
                  onClick={() => void save(null)}
                >
                  Reopen
                </Button>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
