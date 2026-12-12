import type { LedgerStatus } from "@/lib/invoice-ledger";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  PencilLine,
  Send,
  type LucideIcon,
} from "lucide-react";

/** One colour per status, always shown with an icon and the word. */
export const STATUS_STYLE: Record<
  LedgerStatus,
  { icon: LucideIcon; chip: string; dot: string }
> = {
  Draft: {
    icon: PencilLine,
    chip: "bg-surface-strong text-[#4f556c]",
    dot: "bg-ink-faint",
  },
  Open: { icon: Send, chip: "bg-brand-50 text-brand-600", dot: "bg-brand" },
  Overdue: {
    icon: AlertTriangle,
    chip: "bg-warn-tint text-[#a8650c]",
    dot: "bg-warn-bright",
  },
  Paid: { icon: CheckCircle2, chip: "bg-ok-tint text-ok", dot: "bg-ok" },
};

export function StatusChip({
  status,
  detail,
  size = "md",
}: {
  status: LedgerStatus;
  detail?: string;
  size?: "sm" | "md";
}) {
  const style = STATUS_STYLE[status];
  const Icon = style.icon;

  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-semibold",
        size === "sm" ? "h-6 px-2 text-[12px]" : "h-7 px-2.5 text-[13px]",
        style.chip,
      )}
    >
      <Icon
        className={size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"}
        strokeWidth={2.3}
        aria-hidden="true"
      />
      {status}
      {detail ? (
        <span className="font-medium opacity-75">· {detail}</span>
      ) : null}
    </span>
  );
}
