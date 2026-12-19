import type { Cost } from "@/app/schema/costs";
import type { WorkHours } from "@/app/schema/work-hours";
import type { LedgerRow } from "@/lib/invoice-ledger";
import { likelyMonthFor } from "@/lib/timesheet-log";
import { addMonths, forecastMonths } from "@/lib/work-hours";

/**
 * What was earned against what it cost, per month of work, with no React and
 * no I/O. Months are YYYY-MM strings and money is in cents.
 */

export interface ExchangeRates {
  /** The day the rates are from. */
  day: string;
  /** Units of each currency for one euro. */
  perEuro: Record<string, number>;
}

/** Reads the daily file of the European Central Bank; null when it is unusable. */
export function parseEcbRates(xml: string): ExchangeRates | null {
  const day = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const perEuro: Record<string, number> = { EUR: 1 };

  for (const match of xml.matchAll(
    /currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g,
  )) {
    const rate = Number(match[2]);

    if (rate > 0) {
      perEuro[match[1]] = rate;
    }
  }

  return day && perEuro.USD ? { day, perEuro } : null;
}

/** Null when one of the two currencies has no rate. */
export function convert(
  cents: number,
  from: string,
  to: string,
  rates: ExchangeRates | null,
) {
  if (from === to) {
    return cents;
  }

  const source = rates?.perEuro[from];
  const target = rates?.perEuro[to];

  return source && target ? (cents / source) * target : null;
}

export function isRunning(cost: Cost, month: string) {
  return cost.every === "once"
    ? cost.from === month
    : cost.from <= month && (!cost.until || cost.until >= month);
}

/** The work part of a cost in one month, in its own currency. */
export function costInMonth(cost: Cost, month: string) {
  if (!isRunning(cost, month)) {
    return 0;
  }

  return (
    ((cost.every === "year" ? cost.amountCents / 12 : cost.amountCents) *
      cost.share) /
    100
  );
}

export interface MarginMonth {
  month: string;
  /** Billed, worked but not billed yet, or still ahead. */
  kind: "invoiced" | "worked" | "forecast";
  hours: number;
  earned: number;
  costs: number;
  /** Invoiced but never received: bank fees and discounts. Part of `costs`. */
  lost: number;
  left: number;
  /** Left over as a part of earned, 0 to 1; null when nothing was earned. */
  margin: number | null;
  /** Put aside for tax out of `left`; 0 while no percentage is set. */
  tax: number;
  /** For the running month: earned by its end at the usual pace. */
  expected: number | null;
}

export interface MarginBook {
  months: MarginMonth[];
  /** Cents per hour of the latest invoice with hours; null without one. */
  rate: number | null;
  /** Costs or invoices left out because their currency has no rate. */
  unconverted: string[];
}

/**
 * Worked hours no invoice has billed yet, by month. Invoices take up the hours
 * oldest first: a bill often holds a few days of the month before or after.
 */
function unbilledHours(
  work: WorkHours,
  sent: { row: LedgerRow; month: string }[],
) {
  const entries = [...work.entries].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
  );
  const firstMonth = entries[0]?.date.slice(0, 7) ?? "";
  // Invoices from before hours were tracked bill none of these entries
  let billed = sent
    .filter(({ month }) => month >= firstMonth)
    .reduce((total, { row }) => total + row.hours, 0);
  const open = new Map<string, number>();

  for (const { date, hours } of entries) {
    const rest = Math.max(0, hours - Math.max(0, billed));

    billed -= hours;

    // Less than a minute or two is rounding on the invoices
    if (rest > 0.05) {
      const month = date.slice(0, 7);

      open.set(month, (open.get(month) ?? 0) + rest);
    }
  }

  return open;
}

export function marginBook({
  rows,
  work,
  costs,
  taxPercent,
  rates,
  currency,
  today,
}: {
  rows: LedgerRow[];
  work: WorkHours;
  costs: Cost[];
  taxPercent: number | null;
  rates: ExchangeRates | null;
  /** Everything is shown in this currency. */
  currency: string;
  today: string;
}): MarginBook {
  const unconverted = new Set<string>();
  const to = (cents: number, from: string) => {
    const converted = convert(cents, from, currency, rates);

    if (converted === null && cents !== 0) {
      unconverted.add(from);
    }

    return converted ?? 0;
  };
  const current = today.slice(0, 7);
  const sent = rows
    .filter((row) => row.status !== "Draft" && likelyMonthFor(row.issued))
    .map((row) => ({ row, month: likelyMonthFor(row.issued) }))
    .sort((a, b) => a.row.issued.localeCompare(b.row.issued));
  const latestHourly = sent.filter(({ row }) => row.hours > 0).pop()?.row;
  const rate = latestHourly
    ? to(latestHourly.cents, latestHourly.currency) / latestHourly.hours
    : null;
  const billedUntil =
    sent
      .map(({ month }) => month)
      .sort()
      .pop() ?? "";
  const unbilled = unbilledHours(work, sent);
  const workedIn = (month: string) =>
    work.entries
      .filter((entry) => entry.date.startsWith(month))
      .reduce((total, entry) => total + entry.hours, 0);
  const ahead = new Map(
    (forecastMonths(work, today)?.months ?? []).map((item) => [
      item.month,
      item.hours,
    ]),
  );
  const candidates = [
    ...sent.map(({ month }) => month),
    ...[...unbilled.keys()].filter((month) => month > billedUntil),
    current,
  ].sort();
  const last =
    rate !== null && ahead.size > 0 ? addMonths(current, 3) : current;
  const months: MarginMonth[] = [];

  for (let month = candidates[0]; month <= last; month = addMonths(month, 1)) {
    const invoices = sent.filter((item) => item.month === month);
    const isBilled = invoices.length > 0 || month <= billedUntil;
    const open = unbilled.get(month) ?? 0;
    // The first days of a month may be on the invoice of the month before
    const predicted =
      ((ahead.get(month) ?? 0) - (workedIn(month) - open)) * (rate ?? 0);
    const hours = isBilled
      ? invoices.reduce((total, { row }) => total + row.hours, 0)
      : month > current
        ? (ahead.get(month) ?? 0)
        : open;
    const earned = isBilled
      ? invoices.reduce(
          (total, { row }) => total + to(row.cents, row.currency),
          0,
        )
      : hours * (rate ?? 0);
    const lost = invoices.reduce(
      (total, { row }) =>
        total + to(Math.max(0, -(row.differenceCents ?? 0)), row.currency),
      0,
    );
    const spent =
      lost +
      costs.reduce(
        (total, cost) => total + to(costInMonth(cost, month), cost.currency),
        0,
      );
    const left = earned - spent;

    months.push({
      month,
      kind: isBilled ? "invoiced" : month > current ? "forecast" : "worked",
      hours,
      earned,
      costs: spent,
      lost,
      left,
      margin: earned > 0 ? left / earned : null,
      tax: Math.max(0, left) * ((taxPercent ?? 0) / 100),
      expected:
        !isBilled && month === current && predicted > earned ? predicted : null,
    });
  }

  return { months, rate, unconverted: [...unconverted] };
}
