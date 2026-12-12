import type { AuditEntry } from "@/lib/invoice-workflow";
import { cn } from "@/lib/utils";

const DOT: Record<AuditEntry["kind"], string> = {
  Saved: "bg-ink-faint",
  Status: "bg-brand",
  Approval: "bg-teal",
  Payment: "bg-ok",
};

export function timeLabel(iso: string) {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** The history of one invoice, newest first. */
export function HistoryList({ entries }: { entries: AuditEntry[] }) {
  return (
    <ol className="space-y-2.5">
      {entries.map((entry) => (
        <li key={entry.id} className="flex gap-2.5 text-[13px]">
          <span
            className={cn(
              "mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full",
              DOT[entry.kind],
            )}
          />
          <span className="min-w-0">
            <span className="font-medium text-ink">{entry.title}</span>
            {entry.detail ? (
              <span className="text-ink-soft"> · {entry.detail}</span>
            ) : null}
            <span className="tabular block text-[12px] text-ink-faint">
              {timeLabel(entry.at)}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export const AUDIT_DOT = DOT;
