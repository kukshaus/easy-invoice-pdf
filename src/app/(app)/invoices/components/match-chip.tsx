import type { CheckState, MatchStatus } from "@/lib/invoice-workflow";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Info,
  PencilLine,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

const MATCH: Record<MatchStatus, { icon: LucideIcon; chip: string }> = {
  Matched: { icon: CheckCircle2, chip: "bg-ok-tint text-ok" },
  Exception: { icon: AlertTriangle, chip: "bg-warn-tint text-[#a8650c]" },
  Accepted: { icon: ShieldCheck, chip: "bg-teal-tint text-[#0d8577]" },
  "Not paid": { icon: CircleDashed, chip: "bg-brand-50 text-brand-600" },
  Draft: { icon: PencilLine, chip: "bg-surface-strong text-[#4f556c]" },
};

export function MatchChip({ status }: { status: MatchStatus }) {
  const { icon: Icon, chip } = MATCH[status];

  return (
    <span
      data-match={status}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[12px] font-semibold",
        chip,
      )}
    >
      <Icon className="h-3 w-3" strokeWidth={2.3} aria-hidden="true" />
      {status}
    </span>
  );
}

const CHECK: Record<
  CheckState,
  { icon: LucideIcon; color: string; word: string }
> = {
  ok: { icon: CheckCircle2, color: "text-ok", word: "OK" },
  exception: {
    icon: AlertTriangle,
    color: "text-[#a8650c]",
    word: "Exception",
  },
  accepted: { icon: ShieldCheck, color: "text-[#0d8577]", word: "Accepted" },
  info: { icon: Info, color: "text-brand-600", word: "Note" },
  pending: { icon: CircleDashed, color: "text-ink-faint", word: "Waiting" },
};

export function CheckIcon({ state }: { state: CheckState }) {
  const { icon: Icon, color, word } = CHECK[state];

  return (
    <span className={cn("flex shrink-0 items-center gap-1", color)}>
      <Icon className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
      <span className="sr-only">{word}</span>
    </span>
  );
}
