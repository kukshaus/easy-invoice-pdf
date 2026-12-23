import { cn } from "@/lib/utils";
import { ArrowUpRight, type LucideIcon } from "lucide-react";

export type Tone = "accent" | "amber" | "green" | "teal" | "grey";

const TILE: Record<Tone, string> = {
  accent: "bg-brand-50 text-brand-600",
  amber: "bg-warn-tint text-warn",
  green: "bg-ok-tint text-ok",
  teal: "bg-teal-tint text-[#0d8577]",
  grey: "bg-surface-strong text-ink-muted",
};

export function IconTile({
  icon: Icon,
  tone = "accent",
  className,
}: {
  icon: LucideIcon;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[12px]",
        TILE[tone],
        className,
      )}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
    </span>
  );
}

/**
 * A figure with its label and a few supporting rows. The corner button filters
 * the table to the invoices the figure is made of.
 */
export function KpiCard({
  icon,
  tone,
  label,
  value,
  sub,
  rows,
  filter,
  isHighlighted = false,
}: {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  value: string;
  /** A second figure under the main one, such as the same amount in euros. */
  sub?: string;
  rows: { label: string; value: string }[];
  filter?: { label: string; onClick: () => void };
  isHighlighted?: boolean;
}) {
  return (
    <section
      className={cn(
        "card flex min-w-0 flex-col p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lift",
        isHighlighted && "border-brand-300 ring-4 ring-brand-50",
      )}
    >
      <div className="flex items-center gap-3">
        <IconTile icon={icon} tone={tone} />
        <h2 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink-muted">
          {label}
        </h2>
        {filter ? (
          <button
            type="button"
            onClick={filter.onClick}
            aria-label={filter.label}
            title={filter.label}
            className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line text-ink-soft transition-colors hover:border-brand hover:text-brand"
          >
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <p className="tabular mt-4 truncate text-[26px] font-bold leading-none tracking-[-0.03em] text-ink xl:text-[30px]">
        {value}
      </p>
      {sub ? (
        <p className="tabular mt-2 truncate text-[13.5px] font-semibold text-ink-muted">
          {sub}
        </p>
      ) : null}

      <dl className="mt-4 space-y-1.5 border-t border-line-soft pt-3 text-[12.5px]">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3"
          >
            <dt className="min-w-0 truncate text-ink-soft">{row.label}</dt>
            <dd className="tabular shrink-0 font-semibold text-ink">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
