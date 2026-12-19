import { COST_CATEGORY_LABELS, type Cost } from "@/app/schema/costs";
import {
  convert,
  costInMonth,
  isRunning,
  type ExchangeRates,
} from "@/lib/costs";
import { monthName } from "@/lib/timesheet-log";
import { cn } from "@/lib/utils";
import { Pencil, Trash2 } from "lucide-react";
import { money } from "../format";

const CYCLE = { month: "a month", year: "a year", once: "once" };

function period(cost: Cost) {
  if (cost.every === "once") {
    return monthName(cost.from);
  }

  return cost.until
    ? `${monthName(cost.from)} to ${monthName(cost.until)}`
    : `since ${monthName(cost.from)}`;
}

/** The costs that count in a month, biggest first, and then all the others. */
export function CostList({
  costs,
  lost,
  month,
  currency,
  rates,
  busyId,
  onEdit,
  onRemove,
}: {
  costs: Cost[];
  /** Fees and discounts taken from the invoices of the month. */
  lost: number;
  month: string;
  currency: string;
  rates: ExchangeRates | null;
  busyId: string | null;
  onEdit: (cost: Cost) => void;
  onRemove: (cost: Cost) => void;
}) {
  const items = costs
    .map((cost) => ({
      cost,
      cents: convert(costInMonth(cost, month), cost.currency, currency, rates),
    }))
    .sort(
      (a, b) =>
        (b.cents ?? 0) - (a.cents ?? 0) ||
        b.cost.from.localeCompare(a.cost.from) ||
        a.cost.name.localeCompare(b.cost.name),
    );
  const total = items.reduce((sum, { cents }) => sum + (cents ?? 0), lost);

  return (
    <section className="card h-full p-5" data-section="costs">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-ink">
          Costs in {monthName(month)}
        </h2>
        <p className="tabular text-[14px] font-semibold text-ink">
          {money(total, currency)}
        </p>
      </div>

      <ul className="mt-3 divide-y divide-line-soft">
        {items.map(({ cost, cents }) => {
          const counts = isRunning(cost, month) && cost.share > 0;

          return (
            <li
              key={cost.id}
              data-cost={cost.name}
              className="flex items-center gap-3 py-3"
            >
              <div className={cn("min-w-0 flex-1", !counts && "opacity-60")}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">
                    {cost.name}
                  </span>
                  <span className="tabular shrink-0 text-[13.5px] font-semibold text-ink">
                    {counts
                      ? cents === null
                        ? "No rate"
                        : money(cents, currency)
                      : "—"}
                  </span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-ink-soft">
                  {COST_CATEGORY_LABELS[cost.category]} ·{" "}
                  {money(cost.amountCents, cost.currency)} {CYCLE[cost.every]} ·{" "}
                  {cost.share === 0
                    ? "not counted as work"
                    : cost.share < 100
                      ? `${cost.share} % for work`
                      : period(cost)}
                </p>
                {counts && total > 0 ? (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-strong">
                    <div
                      className="h-full rounded-full bg-teal"
                      style={{
                        width: `${Math.max(1, ((cents ?? 0) / total) * 100)}%`,
                      }}
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label={`Edit ${cost.name}`}
                  title="Edit"
                  onClick={() => onEdit(cost)}
                  className="focus-ring grid h-8 w-8 place-items-center rounded-[9px] text-ink-soft hover:bg-surface hover:text-ink"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${cost.name}`}
                  title="Delete"
                  disabled={busyId === cost.id}
                  onClick={() => onRemove(cost)}
                  className="focus-ring grid h-8 w-8 place-items-center rounded-[9px] text-ink-soft hover:bg-bad-tint hover:text-bad"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
        {lost > 0 ? (
          <li className="flex items-baseline justify-between gap-3 py-3">
            <div>
              <p className="text-[13.5px] font-semibold text-ink">
                Lost on payment
              </p>
              <p className="mt-0.5 text-[12.5px] text-ink-soft">
                Invoiced but not received: bank fees and discounts
              </p>
            </div>
            <span className="tabular text-[13.5px] font-semibold text-ink">
              {money(lost, currency)}
            </span>
          </li>
        ) : null}
      </ul>

      {rates ? (
        <p className="mt-3 text-[12.5px] text-ink-soft">
          Other currencies are converted with the European Central Bank rates of{" "}
          {rates.day}.
        </p>
      ) : null}
    </section>
  );
}
