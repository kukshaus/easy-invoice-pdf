import { cn } from "@/lib/utils";
import { addDays, type WorkWeek } from "@/lib/work-hours";
import { dayLabel } from "../format";
import { hoursLabel } from "./timesheet-table";
import { STATUS_BAR, STATUS_LABEL } from "./week-goal-chart";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** What is left of, or over, the goal, in words. */
export function goalGap({ hours, goal, status }: WorkWeek) {
  if (status === "below") {
    return `${hoursLabel(goal.min - hours)} h to the minimum`;
  }

  return status === "above"
    ? `${hoursLabel(hours - goal.max)} h over the maximum`
    : `${hoursLabel(goal.max - hours)} h left to the maximum`;
}

/** One week: how full the goal is, the hours per day and the entries. */
export function WeekDetail({ week }: { week: WorkWeek }) {
  const scale = Math.max(week.hours, week.goal.max) * 1.1;
  const longest = Math.max(1, ...week.days.map((day) => day.hours));

  return (
    <section className="card flex h-full flex-col p-5" data-section="week">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            {week.isCurrent ? "This week" : "Selected week"}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            {dayLabel(week.monday, { year: false })} –{" "}
            {dayLabel(addDays(week.monday, 6))}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-2.5 py-1 text-[12px] font-semibold text-ink-muted">
          <span
            className={cn("h-2 w-2 rounded-full", STATUS_BAR[week.status])}
          />
          {STATUS_LABEL[week.status]}
        </span>
      </div>

      <div className="relative mt-4 h-3 overflow-hidden rounded-full bg-surface-strong">
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-500",
            STATUS_BAR[week.status],
          )}
          style={{ width: `${(week.hours / scale) * 100}%` }}
        />
        {[week.goal.min, week.goal.max].map((hours, index) => (
          <span
            key={index}
            className="absolute inset-y-0 w-0.5 bg-ink"
            style={{ left: `${(hours / scale) * 100}%` }}
          />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-3 text-[12.5px] text-ink-soft">
        <span className="tabular font-semibold text-ink">
          {hoursLabel(week.hours)} h of {week.goal.min}–{week.goal.max} h
        </span>
        {goalGap(week)}
      </p>

      <ul className="mt-4 space-y-2 border-t border-line-soft pt-4">
        {week.days.map((day, index) => (
          <li
            key={day.day}
            className="flex items-center gap-3 text-[12.5px]"
            title={`${dayLabel(day.day)}: ${hoursLabel(day.hours)} h`}
          >
            <span className="w-8 text-ink-soft">{WEEKDAYS[index]}</span>
            <span className="h-3 flex-1">
              <span
                className="block h-full rounded-r-[4px] bg-brand-300"
                style={{ width: `${(day.hours / longest) * 100}%` }}
              />
            </span>
            <span
              className={cn(
                "tabular w-10 text-right font-semibold",
                day.hours ? "text-ink" : "text-ink-faint",
              )}
            >
              {day.hours ? hoursLabel(day.hours) : "—"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The sheet rows behind the selected week. */
export function WeekEntries({ week }: { week: WorkWeek }) {
  return (
    <details className="card mt-4 p-5" data-section="entries">
      <summary className="focus-ring cursor-pointer rounded-[8px] text-[14px] font-semibold text-ink">
        {week.entries.length} {week.entries.length === 1 ? "entry" : "entries"}{" "}
        in the week of {dayLabel(week.monday)}
      </summary>
      <ul className="mt-3 divide-y divide-line-soft rounded-[14px] border border-line">
        {week.entries.map((entry, index) => (
          <li
            key={index}
            className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-3.5 py-2.5 text-[13px]"
          >
            <span className="tabular w-[52px] font-semibold text-ink">
              {dayLabel(entry.date, { year: false })}
            </span>
            <span className="tabular text-ink-soft">
              {entry.start}–{entry.end}
            </span>
            <span className="w-full min-w-0 text-ink-muted sm:w-auto sm:flex-1">
              {entry.description || "No description"}
            </span>
            <span className="tabular font-semibold text-ink">
              {hoursLabel(entry.hours)} h
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
