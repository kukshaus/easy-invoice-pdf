import type { SavedInvoice } from "@/app/schema/saved-invoice";
import { daysBetween, toCents, type LedgerRow } from "@/lib/invoice-ledger";

/**
 * The views beyond the invoice list: money falling due, client approvals,
 * reconciling what arrived against what was invoiced, and the audit trail.
 * Pure functions over the ledger, like invoice-ledger.ts.
 */

function isUnpaid(row: LedgerRow) {
  return row.status === "Open" || row.status === "Overdue";
}

function addDays(isoDay: string, days: number) {
  const [year, month, day] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));

  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- falling due

export type DueBucketKey = "overdue" | "week" | "month" | "later";

export interface DueBucket {
  key: DueBucketKey;
  label: string;
  cents: number;
  count: number;
  ids: string[];
}

export interface DuePoint {
  /** YYYY-MM-DD */
  day: string;
  /** Unpaid money due on or before this day. */
  cents: number;
  /** The part of it the client has already approved. */
  approvedCents: number;
}

export interface FallingDue {
  buckets: DueBucket[];
  points: DuePoint[];
  totalCents: number;
  approvedCents: number;
  from: string;
  to: string;
}

/**
 * Unpaid money by due date, cumulative from today. Whatever is already overdue
 * is owed today, so the curve starts there.
 */
export function fallingDue(rows: LedgerRow[], today: string): FallingDue {
  const unpaid = rows
    .filter(isUnpaid)
    .sort((a, b) => a.due.localeCompare(b.due));

  const buckets: DueBucket[] = [
    { key: "overdue", label: "Overdue", cents: 0, count: 0, ids: [] },
    { key: "week", label: "Next 7 days", cents: 0, count: 0, ids: [] },
    { key: "month", label: "In 8 to 30 days", cents: 0, count: 0, ids: [] },
    { key: "later", label: "Later", cents: 0, count: 0, ids: [] },
  ];

  const perDay = new Map<string, { cents: number; approvedCents: number }>();
  let last = addDays(today, 30);

  for (const row of unpaid) {
    const bucket =
      row.status === "Overdue"
        ? buckets[0]
        : row.daysLeft <= 7
          ? buckets[1]
          : row.daysLeft <= 30
            ? buckets[2]
            : buckets[3];

    bucket.cents += row.cents;
    bucket.count += 1;
    bucket.ids.push(row.id);

    // Overdue money and money with an unreadable due date is owed now
    const day = row.status === "Overdue" || row.due < today ? today : row.due;
    const entry = perDay.get(day) ?? { cents: 0, approvedCents: 0 };

    entry.cents += row.cents;
    entry.approvedCents += row.approvedOn ? row.cents : 0;
    perDay.set(day, entry);

    if (day > last) {
      last = day;
    }
  }

  const points: DuePoint[] = [];
  let cents = 0;
  let approvedCents = 0;

  for (const day of [...new Set([today, ...perDay.keys(), last])].sort()) {
    const entry = perDay.get(day);

    cents += entry?.cents ?? 0;
    approvedCents += entry?.approvedCents ?? 0;
    points.push({ day, cents, approvedCents });
  }

  return {
    buckets,
    points,
    totalCents: cents,
    approvedCents,
    from: today,
    to: last,
  };
}

// ------------------------------------------------------------------ approvals

export interface ApprovalSummary {
  /** Sent, unpaid and not approved by the client yet; oldest first. */
  waiting: LedgerRow[];
  waitingCents: number;
  /** Days since the oldest waiting invoice was issued; null when none wait. */
  oldestDays: number | null;
  /** Approved by the client and not paid yet; earliest due date first. */
  approved: LedgerRow[];
  approvedCents: number;
  /** Approved in the last 7 days (today included), paid or not. */
  approvedThisWeekCents: number;
  approvedThisWeekCount: number;
  /** Mean days from issue to approval; null when nothing was approved. */
  averageDaysToApprove: number | null;
}

export function approvalSummary(
  rows: LedgerRow[],
  today: string,
): ApprovalSummary {
  const waiting = rows
    .filter((row) => isUnpaid(row) && !row.approvedOn)
    .sort((a, b) => a.issued.localeCompare(b.issued));
  const approved = rows
    .filter((row) => isUnpaid(row) && row.approvedOn)
    .sort((a, b) => a.due.localeCompare(b.due));

  const weekStart = addDays(today, -6);
  let approvedThisWeekCents = 0;
  let approvedThisWeekCount = 0;
  let days = 0;
  let counted = 0;

  for (const row of rows) {
    if (!row.approvedOn || row.status === "Draft") {
      continue;
    }

    if (row.approvedOn >= weekStart && row.approvedOn <= today) {
      approvedThisWeekCents += row.cents;
      approvedThisWeekCount += 1;
    }

    days += Math.max(0, daysBetween(row.issued, row.approvedOn));
    counted += 1;
  }

  const sum = (list: LedgerRow[]) =>
    list.reduce((total, row) => total + row.cents, 0);

  return {
    waiting,
    waitingCents: sum(waiting),
    oldestDays: waiting[0]
      ? Math.max(0, daysBetween(waiting[0].issued, today))
      : null,
    approved,
    approvedCents: sum(approved),
    approvedThisWeekCents,
    approvedThisWeekCount,
    averageDaysToApprove: counted > 0 ? Math.round(days / counted) : null,
  };
}

// ------------------------------------------------------------- reconciliation

export const TOLERANCES = [0, 1, 2] as const;

export type Tolerance = (typeof TOLERANCES)[number];

export type CheckState = "ok" | "exception" | "accepted" | "info" | "pending";

export interface Check {
  key: "lines" | "amount" | "timing";
  label: string;
  state: CheckState;
  detail: string;
}

export type MatchStatus =
  | "Matched"
  | "Exception"
  | "Accepted"
  | "Not paid"
  | "Draft";

export interface Reconciliation {
  row: LedgerRow;
  status: MatchStatus;
  checks: Check[];
  /** The invoice lines added up again, in cents. */
  linesCents: number;
  /** Lines minus the invoice total. */
  linesDifferenceCents: number;
  /** Largest difference between received and invoiced that still matches. */
  toleranceCents: number;
  /** Days paid after the due date; 0 when on time or unpaid. */
  daysLate: number;
  exceptionCount: number;
}

function lineCents(
  item: SavedInvoice["versions"][number]["data"]["items"][number],
) {
  const gross = Number(item.preTaxAmount);

  if (Number.isFinite(gross) && gross > 0) {
    return toCents(gross);
  }

  const net = (Number(item.amount) || 0) * (Number(item.netPrice) || 0);
  const vat = typeof item.vat === "number" ? item.vat : 0;

  return toCents(net * (1 + vat / 100));
}

/**
 * Three checks per invoice: do the lines add up to the total, did the amount
 * that arrived match the invoice (within `tolerance` percent), and was it on
 * time. A difference the user has accepted with a reason no longer blocks.
 */
export function reconcile(
  row: LedgerRow,
  invoice: SavedInvoice,
  tolerance: Tolerance,
): Reconciliation {
  const items = invoice.versions[invoice.versions.length - 1].data.items;
  const linesCents = items.reduce((sum, item) => sum + lineCents(item), 0);
  const linesDifferenceCents = linesCents - row.cents;
  // Each line is rounded on its own, so allow one cent per line
  const linesMatch =
    Math.abs(linesDifferenceCents) <= Math.max(1, items.length);
  const toleranceCents = Math.round((row.cents * tolerance) / 100);
  const isPaid = row.status === "Paid";
  const daysLate =
    isPaid && row.paidOn ? Math.max(0, daysBetween(row.due, row.paidOn)) : 0;

  const lines: Check = {
    key: "lines",
    label: "Lines add up to the total",
    state: linesMatch ? "ok" : "exception",
    detail: linesMatch
      ? `${items.length} ${items.length === 1 ? "line" : "lines"}`
      : "The lines and the invoice total differ",
  };

  let amount: Check;

  if (!isPaid) {
    amount = {
      key: "amount",
      label: "Payment matches the invoice",
      state: "pending",
      detail: "No payment recorded yet",
    };
  } else if (row.differenceCents === null) {
    amount = {
      key: "amount",
      label: "Payment matches the invoice",
      state: "info",
      detail: "No amount recorded, counted as paid in full",
    };
  } else if (Math.abs(row.differenceCents) <= toleranceCents) {
    amount = {
      key: "amount",
      label: "Payment matches the invoice",
      state: "ok",
      detail:
        row.differenceCents === 0 ? "Paid in full" : "Within the tolerance",
    };
  } else {
    amount = {
      key: "amount",
      label: "Payment matches the invoice",
      state: row.differenceReason ? "accepted" : "exception",
      detail:
        row.differenceCents < 0
          ? "Less arrived than invoiced"
          : "More arrived than invoiced",
    };
  }

  const timing: Check = !isPaid
    ? {
        key: "timing",
        label: "Paid on time",
        state: "pending",
        detail:
          row.status === "Overdue"
            ? `Overdue by ${row.daysOverdue} ${row.daysOverdue === 1 ? "day" : "days"}`
            : "Not paid yet",
      }
    : {
        key: "timing",
        label: "Paid on time",
        state: daysLate > 0 ? "info" : "ok",
        detail:
          daysLate > 0
            ? `Paid ${daysLate} ${daysLate === 1 ? "day" : "days"} late`
            : "On or before the due date",
      };

  const checks = [lines, amount, timing];
  const exceptionCount = checks.filter(
    (check) => check.state === "exception",
  ).length;

  const status: MatchStatus =
    row.status === "Draft"
      ? "Draft"
      : exceptionCount > 0
        ? "Exception"
        : !isPaid
          ? "Not paid"
          : amount.state === "accepted"
            ? "Accepted"
            : "Matched";

  return {
    row,
    status,
    checks,
    linesCents,
    linesDifferenceCents,
    toleranceCents,
    daysLate,
    exceptionCount,
  };
}

const MATCH_ORDER: Record<MatchStatus, number> = {
  Exception: 0,
  "Not paid": 1,
  Accepted: 2,
  Matched: 3,
  Draft: 4,
};

/** Every invoice reconciled, exceptions first, then newest issue date. */
export function reconcileAll(
  rows: LedgerRow[],
  invoices: Map<string, SavedInvoice>,
  tolerance: Tolerance,
) {
  return rows
    .flatMap((row) => {
      const invoice = invoices.get(row.id);

      return invoice ? [reconcile(row, invoice, tolerance)] : [];
    })
    .sort(
      (a, b) =>
        MATCH_ORDER[a.status] - MATCH_ORDER[b.status] ||
        b.row.issued.localeCompare(a.row.issued),
    );
}

// ---------------------------------------------------------------- audit trail

export const AUDIT_KINDS = ["Saved", "Status", "Approval", "Payment"] as const;

export type AuditKind = (typeof AUDIT_KINDS)[number];

export interface AuditEntry {
  id: string;
  /** ISO timestamp */
  at: string;
  invoiceId: string;
  number: string;
  buyer: string;
  kind: AuditKind;
  title: string;
  detail: string;
}

const REASON_LABEL: Record<string, string> = {
  "bank-fee": "bank fee",
  discount: "discount",
  "written-off": "written off",
};

/** Everything that happened to the saved invoices, newest first. */
export function auditTrail(invoices: SavedInvoice[]): AuditEntry[] {
  const entries: AuditEntry[] = [];

  for (const invoice of invoices) {
    const latest = invoice.versions[invoice.versions.length - 1].data;
    const base = {
      invoiceId: invoice.id,
      number: latest.invoiceNumberObject?.value ?? "",
      buyer: latest.buyer?.name ?? "",
    };

    for (const version of invoice.versions) {
      entries.push({
        ...base,
        id: `${invoice.id}-v${version.version}`,
        at: version.savedAt,
        kind: "Saved",
        title: version.version === 1 ? "Invoice saved" : "New version saved",
        detail: `Version ${version.version} · total ${toCents(version.data.total) / 100} ${version.data.currency}`,
      });
    }

    (invoice.paymentEvents ?? []).forEach((event, index) => {
      const action = event.action ?? "status";
      const id = `${invoice.id}-e${index}-${event.at}`;

      if (action === "approved") {
        entries.push({
          ...base,
          id,
          at: event.at,
          kind: "Approval",
          title: "Approved by the client",
          detail: event.detail ? `Approval dated ${event.detail}` : "",
        });
      } else if (action === "approval-withdrawn") {
        entries.push({
          ...base,
          id,
          at: event.at,
          kind: "Approval",
          title: "Approval withdrawn",
          detail: "",
        });
      } else if (action === "difference-accepted") {
        entries.push({
          ...base,
          id,
          at: event.at,
          kind: "Payment",
          title: "Payment difference accepted",
          detail: `Reason: ${REASON_LABEL[event.detail ?? ""] ?? "not given"}`,
        });
      } else if (action === "difference-reopened") {
        entries.push({
          ...base,
          id,
          at: event.at,
          kind: "Payment",
          title: "Payment difference reopened",
          detail: "",
        });
      } else {
        entries.push({
          ...base,
          id,
          at: event.at,
          kind: event.state === "paid" ? "Payment" : "Status",
          title:
            event.state === "paid"
              ? "Marked as paid"
              : event.state === "draft"
                ? "Marked as draft"
                : "Marked as sent, waiting for payment",
          detail: "",
        });
      }
    });
  }

  return entries.sort((a, b) => b.at.localeCompare(a.at));
}
