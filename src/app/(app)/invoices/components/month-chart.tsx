import type { MonthBucket } from "@/lib/invoice-ledger";
import { cn } from "@/lib/utils";
import { money, monthLabel, shortMoney } from "../format";

/**
 * Invoiced per month for the last six months, each bar split into what has
 * been paid and what is still owed. A month is a button: it filters the table
 * to the invoices issued in it.
 */
export function MonthChart({
  months,
  currency,
  selected,
  onSelect,
}: {
  months: MonthBucket[];
  currency: string;
  selected: string | null;
  onSelect: (month: string | null) => void;
}) {
  const peak = Math.max(
    1,
    ...months.map(({ paidCents, unpaidCents }) => paidCents + unpaidCents),
  );
  const total = months.reduce(
    (sum, { paidCents, unpaidCents }) => sum + paidCents + unpaidCents,
    0,
  );

  return (
    <section className="card flex h-full flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            Invoiced per month
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Last {months.length} months by issue date · {money(total, currency)}
          </p>
        </div>
        <ul className="flex items-center gap-4 text-[12.5px] text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-brand" /> Paid
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-brand-200" /> Not paid
            yet
          </li>
        </ul>
      </div>

      <div className="mt-5 grid flex-1 grid-cols-6 items-end gap-2 sm:gap-4">
        {months.map((bucket) => {
          const sum = bucket.paidCents + bucket.unpaidCents;
          const isSelected = selected === bucket.month;
          const isEmpty = bucket.ids.length === 0;

          return (
            <button
              key={bucket.month}
              type="button"
              disabled={isEmpty}
              aria-pressed={isSelected}
              aria-label={`${monthLabel(bucket.month)} ${bucket.month.slice(0, 4)}: ${money(sum, currency)} invoiced, ${money(bucket.paidCents, currency)} paid`}
              onClick={() => onSelect(isSelected ? null : bucket.month)}
              className={cn(
                "focus-ring group flex h-full min-h-[190px] flex-col items-center justify-end gap-2 rounded-[14px] px-1 pb-2 pt-3 transition-colors",
                isSelected ? "bg-brand-50" : "enabled:hover:bg-surface",
                isEmpty && "cursor-default",
              )}
            >
              <span
                className={cn(
                  "tabular text-[12px] font-semibold",
                  isEmpty ? "text-ink-faint" : "text-ink",
                )}
              >
                {isEmpty ? "—" : shortMoney(sum, currency)}
              </span>
              <span className="flex w-full max-w-[56px] flex-1 flex-col justify-end overflow-hidden rounded-[10px] bg-surface-strong">
                <span
                  className="block w-full bg-brand-200 transition-[height] duration-500"
                  style={{ height: `${(bucket.unpaidCents / peak) * 100}%` }}
                />
                <span
                  className="block w-full bg-brand transition-[height] duration-500"
                  style={{ height: `${(bucket.paidCents / peak) * 100}%` }}
                />
              </span>
              <span
                className={cn(
                  "text-[12.5px] font-medium",
                  isSelected ? "text-brand-600" : "text-ink-soft",
                )}
              >
                {monthLabel(bucket.month)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
