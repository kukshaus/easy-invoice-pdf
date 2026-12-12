import type { DueBucketKey, FallingDue } from "@/lib/invoice-workflow";
import { cn } from "@/lib/utils";
import { dayLabel, money, plural, shortMoney } from "../format";

const WIDTH = 720;
const HEIGHT = 230;
const PAD = { top: 14, right: 16, bottom: 26, left: 52 };

function dayIndex(isoDay: string) {
  const [year, month, day] = isoDay.split("-").map(Number);

  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Unpaid money by due date, adding up from today: how much should have
 * arrived by when. The four tiles split the same money into time windows and
 * filter the table below.
 */
export function FallingDueChart({
  data,
  currency,
  selected,
  onSelect,
}: {
  data: FallingDue;
  currency: string;
  selected: DueBucketKey | null;
  onSelect: (bucket: DueBucketKey | null) => void;
}) {
  const start = dayIndex(data.from);
  const span = Math.max(1, dayIndex(data.to) - start);
  const peak = Math.max(1, data.totalCents);
  const x = (day: string) =>
    PAD.left +
    ((dayIndex(day) - start) / span) * (WIDTH - PAD.left - PAD.right);
  const y = (cents: number) =>
    HEIGHT - PAD.bottom - (cents / peak) * (HEIGHT - PAD.top - PAD.bottom);

  // Money becomes due on a day, so the curve is a staircase
  const steps = (pick: (point: FallingDue["points"][number]) => number) =>
    data.points
      .map((point, index) =>
        index === 0
          ? `M${x(point.day)},${y(pick(point))}`
          : `H${x(point.day)}V${y(pick(point))}`,
      )
      .join("");

  const line = steps((point) => point.cents);
  const approved = steps((point) => point.approvedCents);
  const area = `${line}V${y(0)}H${x(data.from)}Z`;
  const ticks = [0, 0.5, 1].map((share) => Math.round(peak * share));
  const dayTicks = [0, 1 / 3, 2 / 3, 1].map((share) => {
    const date = new Date((start + Math.round(span * share)) * 86_400_000);

    return date.toISOString().slice(0, 10);
  });

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            Money falling due
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            Unpaid invoices added up by due date, from today ·{" "}
            {money(data.totalCents, currency)}
          </p>
        </div>
        <ul className="flex items-center gap-4 text-[12.5px] text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded bg-ink" /> Falling due
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-ok" />
            Approved by the client
          </li>
        </ul>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {data.buckets.map((bucket) => {
          const isSelected = selected === bucket.key;

          return (
            <button
              key={bucket.key}
              type="button"
              disabled={bucket.count === 0}
              aria-pressed={isSelected}
              onClick={() => onSelect(isSelected ? null : bucket.key)}
              className={cn(
                "focus-ring rounded-[14px] border px-3.5 py-2.5 text-left transition-colors",
                isSelected
                  ? "border-brand-300 bg-brand-50"
                  : "border-line enabled:hover:border-line-strong enabled:hover:bg-surface",
                bucket.count === 0 && "cursor-default opacity-60",
              )}
            >
              <span
                className={cn(
                  "tabular block text-[19px] font-bold tracking-[-0.02em]",
                  bucket.key === "overdue" && bucket.count > 0
                    ? "text-[#a8650c]"
                    : "text-ink",
                )}
              >
                {shortMoney(bucket.cents, currency)}
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
                {plural(bucket.count, "invoice")} · {bucket.label}
              </span>
            </button>
          );
        })}
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-4 h-auto w-full"
        role="img"
        aria-label={`${money(data.totalCents, currency)} unpaid falls due by ${dayLabel(data.to)}, of which ${money(data.approvedCents, currency)} is approved by the client`}
      >
        {ticks.map((cents) => (
          <g key={cents}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(cents)}
              y2={y(cents)}
              stroke="#EEF0F5"
            />
            <text
              x={PAD.left - 8}
              y={y(cents) + 4}
              textAnchor="end"
              className="fill-ink-faint text-[11px]"
            >
              {shortMoney(cents, currency)}
            </text>
          </g>
        ))}
        {dayTicks.map((day, index) => (
          <text
            key={day}
            x={x(day)}
            y={HEIGHT - 6}
            textAnchor={index === 0 ? "start" : index === 3 ? "end" : "middle"}
            className="fill-ink-faint text-[11px]"
          >
            {index === 0 ? "Today" : dayLabel(day, { year: false })}
          </text>
        ))}
        <path d={area} fill="#141726" opacity="0.06" />
        <path
          d={approved}
          fill="none"
          stroke="#17905D"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <path d={line} fill="none" stroke="#141726" strokeWidth="2.25" />
        {data.points.slice(0, -1).map((point) => (
          <circle
            key={point.day}
            cx={x(point.day)}
            cy={y(point.cents)}
            r="4"
            fill="#fff"
            stroke="#141726"
            strokeWidth="2"
          >
            <title>{`${dayLabel(point.day)}: ${money(point.cents, currency)}`}</title>
          </circle>
        ))}
      </svg>
    </section>
  );
}
