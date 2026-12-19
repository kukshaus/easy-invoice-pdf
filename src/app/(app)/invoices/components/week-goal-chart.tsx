import type { GoalStatus, WorkWeek } from "@/lib/work-hours";
import { cn } from "@/lib/utils";
import { dayLabel } from "../format";
import { hoursLabel } from "./timesheet-table";

export const STATUS_BAR: Record<GoalStatus, string> = {
  below: "bg-warn-bright",
  within: "bg-ok",
  above: "bg-brand",
};

export const STATUS_LABEL: Record<GoalStatus, string> = {
  below: "Below goal",
  within: "In goal",
  above: "Above goal",
};

/**
 * Hours per week against the goal range, which is the shaded band. The band
 * can step, because the goal is set per month. A week is a button: it opens
 * that week in the card next to the chart.
 */
export function WeekGoalChart({
  weeks,
  selected,
  onSelect,
}: {
  weeks: WorkWeek[];
  selected: string;
  onSelect: (monday: string) => void;
}) {
  const peak =
    Math.max(...weeks.flatMap((week) => [week.hours, week.goal.max])) * 1.12;
  const share = (hours: number) => `${(hours / peak) * 100}%`;

  return (
    <section className="card flex h-full flex-col p-5" data-section="weeks">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Hours per week</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Last {weeks.length} weeks by the Monday they start on
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
          {(["below", "within", "above"] as const).map((status) => (
            <li key={status} className="flex items-center gap-1.5">
              <span
                className={cn("h-2.5 w-2.5 rounded-[3px]", STATUS_BAR[status])}
              />
              {STATUS_LABEL[status]}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 border-y border-dashed border-ink-faint bg-surface-strong" />
            Goal range
          </li>
        </ul>
      </div>

      {/* Reversed, so that on a phone it opens scrolled to the current week */}
      <div className="mt-5 flex flex-1 flex-row-reverse overflow-x-auto">
        <div className="flex min-h-[230px] w-full min-w-[560px] shrink-0">
          {weeks.map((week) => {
            const isSelected = week.monday === selected;

            return (
              <button
                key={week.monday}
                type="button"
                aria-pressed={isSelected}
                aria-label={`Week of ${dayLabel(week.monday)}: ${hoursLabel(week.hours)} hours, goal ${week.goal.min} to ${week.goal.max}, ${STATUS_LABEL[week.status]}${week.isCurrent ? ", still running" : ""}`}
                title={`${dayLabel(week.monday)}: ${hoursLabel(week.hours)} h · goal ${week.goal.min}–${week.goal.max} h · ${STATUS_LABEL[week.status]}${week.isCurrent ? " so far" : ""}`}
                onClick={() => onSelect(week.monday)}
                className={cn(
                  "focus-ring group flex min-w-0 flex-1 flex-col rounded-[10px] transition-colors",
                  isSelected ? "bg-brand-50" : "hover:bg-surface",
                )}
              >
                <span className="relative block w-full flex-1 border-b border-line-strong">
                  <span
                    className="absolute inset-x-0 border-y border-dashed border-ink-faint bg-ink/5"
                    style={{
                      bottom: share(week.goal.min),
                      height: share(week.goal.max - week.goal.min),
                    }}
                  />
                  <span
                    className={cn(
                      "absolute bottom-0 left-1/2 w-6 -translate-x-1/2 rounded-t-[4px] transition-[height] duration-500",
                      STATUS_BAR[week.status],
                    )}
                    style={{ height: share(week.hours) }}
                  />
                  <span
                    className="tabular absolute inset-x-0 pb-1 text-center text-[12px] font-semibold text-ink"
                    style={{ bottom: share(week.hours) }}
                  >
                    {hoursLabel(Math.round(week.hours * 10) / 10)}
                  </span>
                </span>
                <span
                  className={cn(
                    "block w-full py-2 text-center text-[12px] font-medium",
                    isSelected ? "text-brand-600" : "text-ink-soft",
                  )}
                >
                  {week.isCurrent
                    ? "Now"
                    : dayLabel(week.monday, { year: false })}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
