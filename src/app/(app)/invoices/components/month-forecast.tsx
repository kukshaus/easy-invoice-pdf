import { monthName } from "@/lib/timesheet-log";
import type { Forecast, WorkMonth } from "@/lib/work-hours";
import { cn } from "@/lib/utils";
import { monthLabel } from "../format";
import { hoursLabel } from "./timesheet-table";

/**
 * Worked months next to the predicted ones. A predicted bar is striped, and
 * the line on it runs from the slow to the busy case.
 */
export function MonthForecast({
  past,
  forecast,
}: {
  /** Oldest first, ending with the running month. */
  past: WorkMonth[];
  forecast: Forecast;
}) {
  const bars = [
    ...past.map((item) => ({
      month: item.month,
      worked: item.hours,
      total: item.isCurrent ? Math.max(item.projected, item.hours) : item.hours,
      target: item.target,
      range: null,
      isOpen: item.isCurrent,
    })),
    ...forecast.months.map((item) => ({
      month: item.month,
      worked: 0,
      total: item.hours,
      target: item.target,
      range: { low: item.low, high: item.high },
      isOpen: true,
    })),
  ];
  const peak =
    Math.max(
      ...bars.map((bar) =>
        Math.max(bar.total, bar.target.max, bar.range?.high ?? 0),
      ),
    ) * 1.12;
  const share = (hours: number) => `${(hours / peak) * 100}%`;

  return (
    <section className="card mt-4 p-5" data-section="forecast">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[16px] font-semibold text-ink">
            Next months, if you go on like this
          </h2>
          <p className="mt-0.5 text-pretty text-[12.5px] text-ink-soft">
            Based on {hoursLabel(forecast.average)} h a week, your average over
            the last {forecast.weeks} finished weeks. The range uses your
            slowest and busiest four weeks in a row ({hoursLabel(forecast.low)}{" "}
            and {hoursLabel(forecast.high)} h a week). Holidays are not known
            here.
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-brand" /> Worked
          </li>
          <li className="flex items-center gap-1.5">
            <span className="stripes h-2.5 w-2.5 rounded-[3px] border border-brand-300" />
            Predicted
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-3 w-0.5 bg-ink" /> Range
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 border-y border-dashed border-ink-faint bg-surface-strong" />
            Goal range
          </li>
        </ul>
      </div>

      <div className="mt-5 flex flex-row-reverse overflow-x-auto">
        <ul className="flex min-h-[230px] w-full min-w-[620px] shrink-0">
          {bars.map((bar) => (
            <li
              key={bar.month}
              className="flex min-w-0 flex-1 flex-col"
              title={`${monthName(bar.month)}: ${
                bar.range
                  ? `about ${Math.round(bar.total)} h predicted, ${Math.round(bar.range.low)} to ${Math.round(bar.range.high)} h`
                  : bar.isOpen
                    ? `${hoursLabel(bar.worked)} h worked, ${Math.round(bar.total)} h at this pace`
                    : `${hoursLabel(bar.worked)} h worked`
              } · goal ${Math.round(bar.target.min)}–${Math.round(bar.target.max)} h`}
            >
              <span className="relative block w-full flex-1 border-b border-line-strong">
                <span
                  className="absolute inset-x-0 border-y border-dashed border-ink-faint bg-ink/5"
                  style={{
                    bottom: share(bar.target.min),
                    height: share(bar.target.max - bar.target.min),
                  }}
                />
                {bar.isOpen ? (
                  <span
                    className="stripes absolute bottom-0 left-1/2 w-9 -translate-x-1/2 rounded-t-[4px] border border-b-0 border-brand-300"
                    style={{ height: share(bar.total) }}
                  />
                ) : null}
                <span
                  className="absolute bottom-0 left-1/2 w-9 -translate-x-1/2 rounded-t-[4px] bg-brand"
                  style={{ height: share(bar.worked) }}
                />
                {bar.range ? (
                  <span
                    className="absolute left-1/2 w-2.5 -translate-x-1/2 border-y-2 border-ink"
                    style={{
                      bottom: share(bar.range.low),
                      height: share(bar.range.high - bar.range.low),
                    }}
                  >
                    <span className="mx-auto block h-full w-0.5 bg-ink" />
                  </span>
                ) : null}
                <span
                  className="tabular absolute inset-x-0 pb-1 text-center text-[12px] font-semibold text-ink"
                  style={{ bottom: share(bar.range?.high ?? bar.total) }}
                >
                  {bar.isOpen ? "~" : ""}
                  {Math.round(bar.total)}
                </span>
              </span>
              <span
                className={cn(
                  "block pt-2 text-center text-[12px] font-medium",
                  bar.range ? "text-brand-600" : "text-ink-soft",
                )}
              >
                {monthLabel(bar.month)}
              </span>
              <span className="tabular block text-center text-[11.5px] text-ink-soft">
                {bar.range
                  ? `${Math.round(bar.range.low)}–${Math.round(bar.range.high)} h`
                  : bar.isOpen
                    ? `${Math.round(bar.worked)} h so far`
                    : "\u00a0"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
