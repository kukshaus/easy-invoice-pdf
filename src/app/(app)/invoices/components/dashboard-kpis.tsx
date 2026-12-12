import type { LedgerStatus, LedgerSummary } from "@/lib/invoice-ledger";
import {
  AlertTriangle,
  CircleDollarSign,
  FileText,
  Wallet,
} from "lucide-react";
import { money } from "../format";
import { KpiCard } from "./kpi-card";

/** The four figures on top of the invoice list. */
export function DashboardKpis({
  summary,
  currency,
  year,
  onShowStatus,
}: {
  summary: LedgerSummary;
  currency: string;
  year: string;
  onShowStatus: (status: LedgerStatus) => void;
}) {
  const unpaidCount = summary.counts.Open + summary.counts.Overdue;

  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        icon={Wallet}
        tone="accent"
        label="Waiting for payment"
        value={money(summary.outstandingCents, currency)}
        rows={[
          { label: "Invoices", value: String(unpaidCount) },
          {
            label: "Due within 7 days",
            value: money(summary.dueSoonCents, currency),
          },
        ]}
        filter={{
          label: "Show open invoices",
          onClick: () => onShowStatus("Open"),
        }}
      />
      <KpiCard
        icon={AlertTriangle}
        tone={summary.counts.Overdue > 0 ? "amber" : "grey"}
        label="Overdue"
        value={money(summary.overdueCents, currency)}
        rows={[
          {
            label: "Invoices",
            value: String(summary.counts.Overdue),
          },
          {
            label: "Share of unpaid",
            value:
              summary.outstandingCents > 0
                ? `${Math.round((summary.overdueCents / summary.outstandingCents) * 100)} %`
                : "—",
          },
        ]}
        filter={{
          label: "Show overdue invoices",
          onClick: () => onShowStatus("Overdue"),
        }}
        isHighlighted={summary.counts.Overdue > 0}
      />
      <KpiCard
        icon={CircleDollarSign}
        tone="green"
        label={`Paid in ${year}`}
        value={money(summary.paidThisYearCents, currency)}
        rows={[
          {
            label: "Paid invoices, all time",
            value: String(summary.counts.Paid),
          },
          {
            label: "Average days to pay",
            value:
              summary.averageDaysToPay === null
                ? "—"
                : String(summary.averageDaysToPay),
          },
        ]}
        filter={{
          label: "Show paid invoices",
          onClick: () => onShowStatus("Paid"),
        }}
      />
      <KpiCard
        icon={FileText}
        tone="teal"
        label={`Invoiced in ${year}`}
        value={money(summary.invoicedThisYearCents, currency)}
        rows={[
          {
            label: "Hours billed",
            value:
              summary.hoursThisYear > 0
                ? summary.hoursThisYear.toLocaleString("en", {
                    maximumFractionDigits: 2,
                  })
                : "—",
          },
          { label: "Drafts", value: String(summary.counts.Draft) },
        ]}
      />
    </div>
  );
}
