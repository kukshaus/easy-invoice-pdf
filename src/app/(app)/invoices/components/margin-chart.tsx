import type { MarginMonth } from "@/lib/costs";
import { monthName } from "@/lib/timesheet-log";
import { cn } from "@/lib/utils";
import { money, monthLabel, shortMoney } from "../format";

export function percent(share: number | null) {
  return share === null ? "—" : `${Math.round(share * 100)} %`;
}

/**
 * One bar per month of work: the costs at the bottom, what is left on top.
 * A predicted part is striped. A month is a button that selects it.
 */
export function MarginChart({
  months,
  currency,
  selected,
  onSelect,
}: {
  months: MarginMonth[];
  currency: string;
  selected: string;
  onSelect: (month: string) => void;
}) {
  const peak =
    Math.max(
      1,
      ...months.map((item) =>
        Math.max(item.earned, item.expected ?? 0, item.costs),
      ),
    ) * 1.1;
  const share = (cents: number) => `${(Math.max(0, cents) / peak) * 100}%`;

  return (
    <section className="card mt-4 p-5" data-section="margin">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[16px] font-semibold text-ink">
            Earned against costs
          </h2>
          <p className="mt-0.5 text-pretty text-[12.5px] text-ink-soft">
            By the month the work was done in. Hours not billed yet count at
            your current rate, and months ahead use your usual weekly hours.
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-brand" /> Left over
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-teal" /> Costs
          </li>
          <li className="flex items-center gap-1.5">
            <span className="stripes h-2.5 w-2.5 rounded-[3px] border border-brand-300" />
            Predicted
          </li>
        </ul>
      </div>

      <div className="mt-5 flex flex-row-reverse overflow-x-auto">
        <div className="flex min-h-[260px] w-full min-w-[620px] shrink-0 gap-1">
          {months.map((item) => {
            const total = item.expected ?? item.earned;
            const isPredicted = item.kind === "forecast";
            const isSelected = item.month === selected;

            return (
              <button
                key={item.month}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(item.month)}
                aria-label={`${monthName(item.month)}: ${money(item.earned, currency)} earned, ${money(item.costs, currency)} costs, ${money(item.left, currency)} left`}
                title={`${monthName(item.month)}: ${money(item.earned, currency)} earned · ${money(item.costs, currency)} costs · ${money(item.left, currency)} left${item.expected ? ` · about ${money(item.expected, currency)} earned by the end of the month` : ""}`}
                className={cn(
                  "focus-ring flex min-w-0 flex-1 flex-col rounded-[12px] px-1 pb-2 pt-2 transition-colors",
                  isSelected ? "bg-brand-50" : "hover:bg-surface",
                )}
              >
                <span className="relative block w-full flex-1 border-b border-line-strong">
                  {item.expected ? (
                    <span
                      className="stripes absolute bottom-0 left-1/2 w-10 -translate-x-1/2 rounded-t-[4px] border border-b-0 border-brand-300"
                      style={{ height: share(item.expected) }}
                    />
                  ) : null}
                  <span
                    className={cn(
                      "absolute bottom-0 left-1/2 w-10 -translate-x-1/2 rounded-t-[4px]",
                      isPredicted
                        ? "stripes border border-b-0 border-brand-300"
                        : "bg-brand",
                    )}
                    style={{ height: share(item.earned) }}
                  />
                  <span
                    className={cn(
                      "absolute bottom-0 left-1/2 w-10 -translate-x-1/2 border-t-2 border-white bg-teal",
                      isPredicted && "opacity-60",
                    )}
                    style={{ height: share(item.costs) }}
                  />
                  <span
                    className="tabular absolute inset-x-0 pb-1 text-center text-[12px] font-semibold text-ink"
                    style={{ bottom: share(Math.max(total, item.costs)) }}
                  >
                    {item.expected || isPredicted ? "~" : ""}
                    {shortMoney(total, currency)}
                  </span>
                </span>
                <span
                  className={cn(
                    "block pt-2 text-center text-[12px] font-medium",
                    isSelected ? "text-brand-600" : "text-ink-soft",
                  )}
                >
                  {monthLabel(item.month)}
                </span>
                <span className="tabular block text-center text-[11.5px] text-ink-soft">
                  {shortMoney(Math.round(item.costs / 100) * 100, currency)}{" "}
                  costs
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
