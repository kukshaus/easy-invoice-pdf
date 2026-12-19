import { SelectNative } from "@/components/ui/select-native";
import { monthName } from "@/lib/timesheet-log";
import type { WorkMonth } from "@/lib/work-hours";
import { dayLabel } from "../format";
import { hoursLabel } from "./timesheet-table";

const WIDTH = 720;
const HEIGHT = 250;
const PAD = { top: 16, right: 64, bottom: 26, left: 40 };

/**
 * Hours added up over a month. The shaded corridor is the weekly goal spread
 * over the days: inside it the month is on track.
 */
export function MonthGoalChart({
  data,
  previous,
  months,
  onSelect,
}: {
  data: WorkMonth;
  /** The month before, drawn for comparison; null when nothing was worked. */
  previous: WorkMonth | null;
  months: string[];
  onSelect: (month: string) => void;
}) {
  const showsForecast = data.isCurrent && data.elapsedDays < data.days;
  const before = previous?.running.slice(0, data.days) ?? [];
  const peak =
    Math.max(
      data.target.max,
      data.hours,
      showsForecast ? data.projected : 0,
      ...before,
    ) * 1.05;
  const x = (day: number) =>
    PAD.left + (day / data.days) * (WIDTH - PAD.left - PAD.right);
  const y = (hours: number) =>
    HEIGHT - PAD.bottom - (hours / peak) * (HEIGHT - PAD.top - PAD.bottom);
  const step = peak > 80 ? 20 : peak > 30 ? 10 : 5;
  const ticks = Array.from(
    { length: Math.floor(peak / step) + 1 },
    (_, index) => index * step,
  );
  const dayOf = (day: number) =>
    `${data.month}-${String(day).padStart(2, "0")}`;
  const path = (running: number[]) =>
    `M${x(0)},${y(0)}${running
      .map((hours, index) => `L${x(index + 1)},${y(hours)}`)
      .join("")}`;
  // Both months up to the same day, so a running month compares fairly
  const sameDay = data.isCurrent
    ? (before[Math.min(data.elapsedDays, before.length) - 1] ?? 0)
    : (previous?.hours ?? 0);
  const difference = data.hours - sameDay;
  const end = data.days;

  return (
    <section className="card h-full p-5" data-section="month">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            Month against goal
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Hours added up day by day · goal {data.goal.min}–{data.goal.max} h a
            week
          </p>
        </div>
        <SelectNative
          aria-label="Month shown"
          className="w-[170px]"
          value={data.month}
          onChange={(event) => onSelect(event.target.value)}
        >
          {months.map((month) => (
            <option key={month} value={month}>
              {monthName(month)}
            </option>
          ))}
        </SelectNative>
      </div>

      {previous && data.elapsedDays > 0 ? (
        <p className="mt-3 text-[13.5px] text-ink-muted" data-compare>
          <strong className="tabular font-semibold text-ink">
            {hoursLabel(Math.abs(difference))} h{" "}
            {difference < 0 ? "less" : "more"}
          </strong>{" "}
          than in {monthName(previous.month)}
          {data.isCurrent
            ? ` by day ${data.elapsedDays} (${hoursLabel(sameDay)} h then)`
            : ` (${hoursLabel(previous.hours)} h)`}
        </p>
      ) : null}

      <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-brand" /> Worked
        </li>
        {previous ? (
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-ink-soft" />
            {monthName(previous.month)}
          </li>
        ) : null}
        {showsForecast ? (
          <li className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-brand-300" />
            At this pace
          </li>
        ) : null}
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-[3px] bg-ok/20" /> On track
        </li>
      </ul>

      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-auto w-full min-w-[560px]"
          role="img"
          aria-label={`${monthName(data.month)}: ${hoursLabel(data.hours)} hours worked, goal for the month ${hoursLabel(data.target.min)} to ${hoursLabel(data.target.max)}`}
        >
          {ticks.map((hours) => (
            <g key={hours}>
              <line
                x1={PAD.left}
                x2={WIDTH - PAD.right}
                y1={y(hours)}
                y2={y(hours)}
                stroke="#EEF0F5"
              />
              <text
                x={PAD.left - 8}
                y={y(hours) + 4}
                textAnchor="end"
                className="fill-ink-soft text-[11px]"
              >
                {hours}
              </text>
            </g>
          ))}
          {[1, 8, 15, 22, end].map((day) => (
            <text
              key={day}
              x={x(day)}
              y={HEIGHT - 6}
              textAnchor="middle"
              className="fill-ink-soft text-[11px]"
            >
              {dayLabel(dayOf(day), { year: false })}
            </text>
          ))}

          <path
            d={`M${x(0)},${y(0)}L${x(end)},${y(data.target.max)}V${y(data.target.min)}Z`}
            fill="#17905D"
            opacity="0.14"
          />
          {[data.target.min, data.target.max].map((hours, index) => (
            <text
              key={index}
              x={x(end) + 8}
              y={y(hours) + 4}
              className="fill-ink-soft text-[11px]"
            >
              {Math.round(hours)} h {index === 0 ? "min" : "max"}
            </text>
          ))}

          {previous ? (
            <path
              d={path(before)}
              fill="none"
              stroke="#6B7086"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          ) : null}
          {showsForecast ? (
            <line
              x1={x(data.elapsedDays)}
              y1={y(data.hours)}
              x2={x(end)}
              y2={y(data.projected)}
              stroke="#AAB4F9"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          ) : null}
          <path
            d={path(data.running)}
            fill="none"
            stroke="#5B6CF2"
            strokeWidth="2.25"
            strokeLinejoin="round"
          />
          {data.elapsedDays > 0 ? (
            <>
              <circle
                cx={x(data.elapsedDays)}
                cy={y(data.hours)}
                r="5"
                fill="#5B6CF2"
                stroke="#fff"
                strokeWidth="2"
              />
              <text
                x={x(data.elapsedDays) - 10}
                y={y(data.hours) - 10}
                textAnchor="end"
                className="fill-ink text-[12px] font-semibold"
              >
                {hoursLabel(data.hours)} h
              </text>
            </>
          ) : null}
          {data.running.map((hours, index) => (
            <rect
              key={index}
              x={x(index + 0.5)}
              y={PAD.top}
              width={x(1) - x(0)}
              height={HEIGHT - PAD.top - PAD.bottom}
              className="fill-transparent hover:fill-ink/5"
            >
              <title>{`${dayLabel(dayOf(index + 1))}: ${hoursLabel(hours)} h so far${previous ? ` · ${hoursLabel(before[index] ?? previous.hours)} h the month before` : ""} · on track from ${hoursLabel((data.goal.min / 7) * (index + 1))} to ${hoursLabel((data.goal.max / 7) * (index + 1))} h`}</title>
            </rect>
          ))}
        </svg>
      </div>
    </section>
  );
}
