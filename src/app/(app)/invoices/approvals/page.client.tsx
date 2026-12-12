"use client";

import { setApprovalAction } from "@/actions/saved-invoices-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { approvalSummary, auditTrail } from "@/lib/invoice-workflow";
import { BadgeCheck, CalendarClock, Hourglass, Stamp } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { HistoryList } from "../components/history-list";
import { Fact, InvoicePicker } from "../components/invoice-picker";
import { KpiCard } from "../components/kpi-card";
import { EmptyCard, PageHeader } from "../components/page-header";
import { StatusChip } from "../components/status-chip";
import { dayLabel, money, plural } from "../format";
import { useInvoiceBook } from "../use-invoice-book";

/**
 * Client approvals: which sent invoices the client has confirmed (the
 * timesheet is accepted, payment is on its way) and which still wait.
 */
export function ApprovalsPageClient() {
  const book = useInvoiceBook();
  const { rows, today, currency } = book;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [approvedOn, setApprovedOn] = useState(today);
  const [isSaving, setIsSaving] = useState(false);

  const summary = useMemo(() => approvalSummary(rows, today), [rows, today]);
  const queue = [...summary.waiting, ...summary.approved];
  const selected =
    queue.find((row) => row.id === selectedId) ?? queue[0] ?? null;
  const invoice = selected ? book.byId.get(selected.id) : undefined;
  const history = useMemo(
    () => (invoice ? auditTrail([invoice]) : []),
    [invoice],
  );
  const next = summary.approved[0] ?? null;

  const save = async (value: string | null) => {
    if (!selected || isSaving) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await setApprovalAction({
        id: selected.id,
        approvedOn: value,
      });

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not save the approval");

        return;
      }

      book.replaceInvoice(result.data.invoice);
      toast.success(
        value
          ? `${selected.number || "Invoice"} approved by the client`
          : `Approval withdrawn for ${selected.number || "the invoice"}`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (book.isLoading) {
    return null;
  }

  const isDateValid =
    /^\d{4}-\d{2}-\d{2}$/.test(approvedOn) && approvedOn <= today;
  const items = invoice
    ? invoice.versions[invoice.versions.length - 1].data.items
    : [];

  const toItem = (row: (typeof queue)[number]) => ({
    id: row.id,
    title: row.number || "Untitled",
    subtitle: row.approvedOn
      ? `${row.buyer || "No client name"} · approved ${dayLabel(row.approvedOn, { year: false })}`
      : `${row.buyer || "No client name"} · sent ${dayLabel(row.issued, { year: false })}`,
    amount: money(row.cents, row.currency),
  });

  return (
    <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
      <PageHeader
        title="Approvals"
        subtitle="Has the client confirmed the invoice? Approved invoices are the money you can count on."
        currency={currency}
        currencies={book.currencies}
        onCurrencyChange={book.setCurrency}
      />

      {book.loadError ? (
        <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
          {book.loadError}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Stamp}
          tone="accent"
          label="Waiting for approval"
          value={money(summary.waitingCents, currency)}
          rows={[
            { label: "Invoices", value: String(summary.waiting.length) },
            {
              label: "Average days to approve",
              value:
                summary.averageDaysToApprove === null
                  ? "—"
                  : String(summary.averageDaysToApprove),
            },
          ]}
        />
        <KpiCard
          icon={Hourglass}
          tone={(summary.oldestDays ?? 0) > 14 ? "amber" : "grey"}
          label="Oldest in queue"
          value={
            summary.oldestDays === null
              ? "—"
              : plural(summary.oldestDays, "day")
          }
          rows={[
            {
              label: "Invoice",
              value: summary.waiting[0]?.number || "—",
            },
            {
              label: "Client",
              value: summary.waiting[0]?.buyer || "—",
            },
          ]}
        />
        <KpiCard
          icon={CalendarClock}
          tone="teal"
          label="Next approved payment"
          value={next ? dayLabel(next.due, { year: false }) : "—"}
          rows={[
            {
              label: "Amount",
              value: next ? money(next.cents, currency) : "—",
            },
            {
              label: "Approved, not paid yet",
              value: money(summary.approvedCents, currency),
            },
          ]}
        />
        <KpiCard
          icon={BadgeCheck}
          tone="green"
          label="Approved in the last 7 days"
          value={money(summary.approvedThisWeekCents, currency)}
          rows={[
            {
              label: "Invoices",
              value: String(summary.approvedThisWeekCount),
            },
            {
              label: "Approved, not paid yet",
              value: String(summary.approved.length),
            },
          ]}
        />
      </div>

      {queue.length === 0 ? (
        <EmptyCard
          title="Nothing is waiting"
          text="Sent invoices that are not paid yet show up here, so you can record when the client approves them."
        />
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-4">
            <InvoicePicker
              title="Waiting for the client"
              hint={money(summary.waitingCents, currency)}
              items={summary.waiting.map(toItem)}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
              emptyText="Every unpaid invoice is approved."
            />
            <InvoicePicker
              title="Approved, payment expected"
              hint={money(summary.approvedCents, currency)}
              items={summary.approved.map(toItem)}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
              emptyText="No approved invoice is waiting for payment."
            />
          </div>

          {selected ? (
            <section className="card min-w-0 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-[17px] font-semibold text-ink">
                    {selected.buyer || "No client name"}
                  </h2>
                  <p className="tabular text-[12.5px] text-ink-soft">
                    {selected.number || "Untitled"}
                  </p>
                </div>
                <StatusChip
                  status={selected.status}
                  detail={selected.approvedOn ? "approved" : "not approved yet"}
                />
              </div>

              <p className="tabular mt-4 text-[30px] font-bold leading-none tracking-[-0.03em] text-ink">
                {money(selected.cents, selected.currency)}
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-4 rounded-[14px] bg-surface p-4 sm:grid-cols-4">
                <Fact label="Invoice date" value={dayLabel(selected.issued)} />
                <Fact label="Due" value={dayLabel(selected.due)} />
                <Fact
                  label="Hours"
                  value={selected.hours ? selected.hours.toFixed(2) : "—"}
                />
                <Fact
                  label="Approved on"
                  value={
                    selected.approvedOn ? dayLabel(selected.approvedOn) : "—"
                  }
                />
              </dl>

              <h3 className="mt-6 text-[13.5px] font-semibold text-ink">
                What the client approves
              </h3>
              <ul className="mt-2 divide-y divide-line-soft rounded-[14px] border border-line">
                {items.map((item, index) => (
                  <li
                    key={index}
                    className="flex items-start justify-between gap-4 px-3.5 py-2.5 text-[13px]"
                  >
                    <span className="min-w-0 text-ink-muted">{item.name}</span>
                    <span className="tabular shrink-0 text-ink-soft">
                      {item.amount} {item.unit ?? ""} ×{" "}
                      {money(Math.round(Number(item.netPrice) * 100), currency)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 rounded-[14px] border border-line p-4">
                {selected.approvedOn ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[13.5px] text-ink-muted">
                      The client approved this invoice on{" "}
                      <strong>{dayLabel(selected.approvedOn)}</strong>. When the
                      money arrives, mark it paid on the Invoices page.
                    </p>
                    <Button
                      _variant="outline"
                      disabled={isSaving}
                      onClick={() => void save(null)}
                    >
                      Withdraw approval
                    </Button>
                  </div>
                ) : (
                  <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(event) => {
                      event.preventDefault();

                      if (isDateValid) {
                        void save(approvedOn);
                      }
                    }}
                  >
                    <div>
                      <Label htmlFor="approved-on">Client approved on</Label>
                      <Input
                        id="approved-on"
                        type="date"
                        className="mt-1.5 w-[170px]"
                        value={approvedOn}
                        max={today}
                        required
                        onChange={(event) => setApprovedOn(event.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={!isDateValid || isSaving}>
                      <BadgeCheck className="mr-2 h-4 w-4" />
                      {isSaving ? "Saving..." : "Record approval"}
                    </Button>
                    {!isDateValid ? (
                      <p className="w-full text-[12.5px] text-bad">
                        The approval date cannot be in the future.
                      </p>
                    ) : null}
                  </form>
                )}
              </div>

              <h3 className="mt-6 text-[13.5px] font-semibold text-ink">
                History
              </h3>
              <div className="mt-2.5">
                <HistoryList entries={history} />
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
