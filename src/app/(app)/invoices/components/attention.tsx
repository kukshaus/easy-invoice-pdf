import type { LedgerRow } from "@/lib/invoice-ledger";
import { AlertTriangle, CalendarClock, CheckCircle2 } from "lucide-react";
import { dayLabel, money, plural } from "../format";
import { IconTile } from "./kpi-card";

const MAX_ITEMS = 5;

/**
 * What needs chasing: overdue invoices first (longest overdue on top), then
 * open ones due within a week.
 */
export function Attention({
  rows,
  onMarkPaid,
}: {
  rows: LedgerRow[];
  onMarkPaid: (row: LedgerRow) => void;
}) {
  const overdue = rows
    .filter(({ status }) => status === "Overdue")
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  const dueSoon = rows
    .filter(({ status, daysLeft }) => status === "Open" && daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const items = [...overdue, ...dueSoon];
  const shown = items.slice(0, MAX_ITEMS);

  return (
    <section className="card flex h-full flex-col p-5">
      <h2 className="text-[16px] font-semibold text-ink">Needs attention</h2>
      <p className="mt-0.5 text-[12.5px] text-ink-soft">
        {items.length === 0
          ? "Nothing overdue, nothing due this week"
          : `${plural(overdue.length, "invoice")} overdue · ${dueSoon.length} due within 7 days`}
      </p>

      {items.length === 0 ? (
        <div className="mt-5 flex flex-1 flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-line p-6 text-center">
          <IconTile icon={CheckCircle2} tone="green" />
          <p className="max-w-[240px] text-pretty text-[13px] text-ink-soft">
            Every sent invoice is either paid or not due yet.
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {shown.map((row) => {
            const isOverdue = row.status === "Overdue";

            return (
              <li
                key={row.id}
                className="flex items-center gap-3 rounded-[14px] border border-line p-3"
              >
                <IconTile
                  icon={isOverdue ? AlertTriangle : CalendarClock}
                  tone={isOverdue ? "amber" : "accent"}
                  className="h-8 w-8 rounded-[10px]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-ink">
                    {row.number || "Untitled"} ·{" "}
                    <span className="tabular">
                      {money(row.cents, row.currency)}
                    </span>
                  </p>
                  <p className="truncate text-[12px] text-ink-soft">
                    {isOverdue
                      ? `${plural(row.daysOverdue, "day")} overdue`
                      : row.daysLeft === 0
                        ? "Due today"
                        : `Due ${dayLabel(row.due, { year: false })}`}{" "}
                    · {row.buyer || "No client name"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkPaid(row)}
                  className="focus-ring shrink-0 rounded-[10px] border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-ink transition-colors hover:border-ok hover:text-ok"
                >
                  Mark paid
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > shown.length ? (
        <p className="mt-3 text-[12.5px] text-ink-soft">
          And {items.length - shown.length} more in the table below.
        </p>
      ) : null}
    </section>
  );
}
