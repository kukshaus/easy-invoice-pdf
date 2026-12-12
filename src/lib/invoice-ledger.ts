import type {
  DifferenceReason,
  SavedInvoice,
} from "@/app/schema/saved-invoice";

/**
 * Everything the invoices dashboard shows is derived here from the saved
 * invoices, with no React and no I/O, so the figures can be tested directly.
 *
 * Dates are compared as YYYY-MM-DD strings, which sort the same way as the
 * days they name. Money is summed in whole cents so totals do not drift.
 */

export const LEDGER_STATUSES = ["Draft", "Open", "Overdue", "Paid"] as const;

export type LedgerStatus = (typeof LEDGER_STATUSES)[number];

export interface LedgerRow {
  id: string;
  number: string;
  buyer: string;
  issued: string;
  due: string;
  cents: number;
  currency: string;
  language: string;
  status: LedgerStatus;
  /** Days past the due date; 0 unless overdue. */
  daysOverdue: number;
  /** Days left until the due date; only meaningful while open. */
  daysLeft: number;
  paidOn: string | null;
  /** Days from issue to payment; null until paid. */
  daysToPay: number | null;
  /** What arrived, in cents; null until paid or when no amount was recorded. */
  receivedCents: number | null;
  /** Received minus invoiced; null when there is no received amount. */
  differenceCents: number | null;
  differenceReason: DifferenceReason | null;
  /** The day the client approved the invoice; null until then. */
  approvedOn: string | null;
  hours: number;
  version: number;
  versionCount: number;
  updatedAt: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(isoDay: string) {
  const [year, month, day] = isoDay.split("-").map(Number);

  return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Whole days from `from` to `to`; 0 when either is not a YYYY-MM-DD day. */
export function daysBetween(from: string, to: string) {
  if (!ISO_DAY.test(from) || !ISO_DAY.test(to)) {
    return 0;
  }

  return dayNumber(to) - dayNumber(from);
}

export function toCents(amount: number) {
  return Math.round((Number.isFinite(amount) ? amount : 0) * 100);
}

const HOUR_UNITS = new Set(["h", "hr", "hrs", "hour", "hours", "std", "std."]);

export function toLedgerRow(invoice: SavedInvoice, today: string): LedgerRow {
  const latest = invoice.versions[invoice.versions.length - 1];
  const data = latest.data;
  const state = invoice.paymentState ?? "open";
  const due = data.paymentDue ?? "";
  const issued = data.dateOfIssue ?? "";
  const overdueBy = daysBetween(due, today);

  const status: LedgerStatus =
    state === "paid"
      ? "Paid"
      : state === "draft"
        ? "Draft"
        : overdueBy > 0
          ? "Overdue"
          : "Open";

  const paidOn = state === "paid" ? (invoice.paidOn ?? null) : null;

  const cents = toCents(data.total);
  const receivedCents =
    state === "paid" ? (invoice.receivedCents ?? null) : null;

  const hours = data.items.reduce((sum, item) => {
    const unit = (item.unit ?? "").trim().toLowerCase();

    return HOUR_UNITS.has(unit) ? sum + (Number(item.amount) || 0) : sum;
  }, 0);

  return {
    id: invoice.id,
    number: data.invoiceNumberObject?.value ?? "",
    buyer: data.buyer?.name ?? "",
    issued,
    due,
    cents,
    currency: data.currency,
    language: data.language,
    status,
    daysOverdue: status === "Overdue" ? overdueBy : 0,
    daysLeft: daysBetween(today, due),
    paidOn,
    daysToPay: paidOn ? Math.max(0, daysBetween(issued, paidOn)) : null,
    receivedCents,
    differenceCents: receivedCents === null ? null : receivedCents - cents,
    differenceReason:
      state === "paid" ? (invoice.differenceReason ?? null) : null,
    approvedOn: invoice.approvedOn ?? null,
    hours,
    version: latest.version,
    versionCount: invoice.versions.length,
    updatedAt: invoice.updatedAt,
  };
}

export function toLedger(invoices: SavedInvoice[], today: string) {
  return invoices.map((invoice) => toLedgerRow(invoice, today));
}

/**
 * Amounts in different currencies cannot be added, so every figure is for one
 * currency. This picks the one with the most invoices (ties: the first seen).
 */
export function mainCurrency(rows: LedgerRow[]) {
  const counts = new Map<string, number>();

  for (const row of rows) {
    counts.set(row.currency, (counts.get(row.currency) ?? 0) + 1);
  }

  let best: string | null = null;

  for (const [currency, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) {
      best = currency;
    }
  }

  return best;
}

export function currenciesOf(rows: LedgerRow[]) {
  return [...new Set(rows.map((row) => row.currency))];
}

export interface LedgerSummary {
  counts: Record<LedgerStatus, number>;
  /** Open and overdue together: what clients still owe. */
  outstandingCents: number;
  overdueCents: number;
  /** Open, due within the next 7 days (today included). */
  dueSoonCents: number;
  dueSoonCount: number;
  /** Paid, by payment date in `year`; the issue date when none is recorded. */
  paidThisYearCents: number;
  /** Everything but drafts, issued in `year`. */
  invoicedThisYearCents: number;
  hoursThisYear: number;
  /** Mean days from issue to payment; null when nothing is paid. */
  averageDaysToPay: number | null;
}

export function summarize(rows: LedgerRow[], today: string): LedgerSummary {
  const year = today.slice(0, 4);

  const counts: Record<LedgerStatus, number> = {
    Draft: 0,
    Open: 0,
    Overdue: 0,
    Paid: 0,
  };

  const summary: LedgerSummary = {
    counts,
    outstandingCents: 0,
    overdueCents: 0,
    dueSoonCents: 0,
    dueSoonCount: 0,
    paidThisYearCents: 0,
    invoicedThisYearCents: 0,
    hoursThisYear: 0,
    averageDaysToPay: null,
  };

  let paidDays = 0;
  let paidWithDate = 0;

  for (const row of rows) {
    counts[row.status] += 1;

    if (row.status === "Open" || row.status === "Overdue") {
      summary.outstandingCents += row.cents;
    }

    if (row.status === "Overdue") {
      summary.overdueCents += row.cents;
    }

    if (row.status === "Open" && row.daysLeft <= 7) {
      summary.dueSoonCents += row.cents;
      summary.dueSoonCount += 1;
    }

    if (row.status === "Paid" && (row.paidOn ?? row.issued).startsWith(year)) {
      summary.paidThisYearCents += row.cents;
    }

    if (row.status !== "Draft" && row.issued.startsWith(year)) {
      summary.invoicedThisYearCents += row.cents;
      summary.hoursThisYear += row.hours;
    }

    if (row.daysToPay !== null) {
      paidDays += row.daysToPay;
      paidWithDate += 1;
    }
  }

  if (paidWithDate > 0) {
    summary.averageDaysToPay = Math.round(paidDays / paidWithDate);
  }

  return summary;
}

export interface MonthBucket {
  /** YYYY-MM */
  month: string;
  paidCents: number;
  /** Invoiced in this month and not paid yet (open or overdue). */
  unpaidCents: number;
  ids: string[];
}

function addMonths(month: string, delta: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, index - 1 + delta, 1));

  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The last `count` months up to and including today's, by issue date. */
export function monthlyInvoiced(
  rows: LedgerRow[],
  today: string,
  count = 6,
): MonthBucket[] {
  const current = today.slice(0, 7);

  const buckets: MonthBucket[] = Array.from({ length: count }, (_, index) => ({
    month: addMonths(current, index - (count - 1)),
    paidCents: 0,
    unpaidCents: 0,
    ids: [],
  }));

  for (const row of rows) {
    if (row.status === "Draft") {
      continue;
    }

    const bucket = buckets.find(
      ({ month }) => month === row.issued.slice(0, 7),
    );

    if (!bucket) {
      continue;
    }

    if (row.status === "Paid") {
      bucket.paidCents += row.cents;
    } else {
      bucket.unpaidCents += row.cents;
    }

    bucket.ids.push(row.id);
  }

  return buckets;
}

export interface ClientShare {
  buyer: string;
  cents: number;
  count: number;
}

/** Invoiced per client (drafts left out), largest first. */
export function byClient(rows: LedgerRow[]): ClientShare[] {
  const shares = new Map<string, ClientShare>();

  for (const row of rows) {
    if (row.status === "Draft") {
      continue;
    }

    const buyer = row.buyer || "No client name";
    const share = shares.get(buyer) ?? { buyer, cents: 0, count: 0 };

    share.cents += row.cents;
    share.count += 1;
    shares.set(buyer, share);
  }

  return [...shares.values()].sort((a, b) => b.cents - a.cents);
}

export type LedgerSort = "due" | "issued" | "amount" | "number" | "updated";

export interface LedgerQuery {
  status: LedgerStatus | null;
  text: string;
  sort: LedgerSort;
  ids: string[] | null;
}

const STATUS_ORDER: Record<LedgerStatus, number> = {
  Overdue: 0,
  Open: 1,
  Draft: 2,
  Paid: 3,
};

export function queryLedger(rows: LedgerRow[], query: LedgerQuery) {
  const term = query.text.trim().toLowerCase();

  const matching = rows.filter((row) => {
    if (query.status && row.status !== query.status) {
      return false;
    }

    if (query.ids && !query.ids.includes(row.id)) {
      return false;
    }

    if (!term) {
      return true;
    }

    return [row.number, row.buyer, (row.cents / 100).toFixed(2), row.status]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });

  const compare: Record<LedgerSort, (a: LedgerRow, b: LedgerRow) => number> = {
    // What needs chasing first: overdue, then open by due date, paid last
    due: (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.status === "Paid"
        ? b.issued.localeCompare(a.issued)
        : a.due.localeCompare(b.due)),
    issued: (a, b) => b.issued.localeCompare(a.issued),
    amount: (a, b) => b.cents - a.cents,
    number: (a, b) => a.number.localeCompare(b.number),
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  };

  return [...matching].sort(compare[query.sort]);
}
