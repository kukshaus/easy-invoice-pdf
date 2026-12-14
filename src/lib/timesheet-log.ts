import {
  TIMESHEET_CHANNEL_LABELS,
  type TimesheetRecord,
} from "@/app/schema/timesheet-record";
import { daysBetween, type LedgerRow } from "@/lib/invoice-ledger";

/**
 * Figures for the log of sent timesheets, derived with no React and no I/O.
 * Days are YYYY-MM-DD strings and months YYYY-MM, which sort like the dates
 * they name.
 */

/** Newest sent first; the same day falls back to the newest entry. */
export function sortRecords(records: TimesheetRecord[]) {
  return [...records].sort(
    (a, b) =>
      b.sentOn.localeCompare(a.sentOn) ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

export interface TimesheetSummary {
  year: string;
  /** Sent in the year of `today`. */
  sentCount: number;
  sentHours: number;
  clientCount: number;
  /** Not confirmed by the client yet, longest waiting first. */
  waiting: TimesheetRecord[];
  oldestWaitingDays: number | null;
  /** Confirmed among those sent this year. */
  confirmedCount: number;
  confirmedHours: number;
  averageDaysToConfirm: number | null;
  /** Sent invoices no timesheet entry points at, oldest first. */
  missing: LedgerRow[];
}

export function timesheetSummary(
  records: TimesheetRecord[],
  rows: LedgerRow[],
  today: string,
): TimesheetSummary {
  const year = today.slice(0, 4);
  const thisYear = records.filter((record) => record.sentOn.startsWith(year));
  const confirmed = thisYear.filter((record) => record.confirmedOn);
  const waiting = records
    .filter((record) => !record.confirmedOn)
    .sort((a, b) => a.sentOn.localeCompare(b.sentOn));

  const daysToConfirm = records
    .filter((record) => record.confirmedOn)
    .map((record) =>
      Math.max(0, daysBetween(record.sentOn, record.confirmedOn ?? "")),
    );

  const linked = new Set(
    records.map((record) => record.invoiceNumber).filter(Boolean),
  );

  return {
    year,
    sentCount: thisYear.length,
    sentHours: sum(thisYear),
    clientCount: new Set(thisYear.map((record) => record.client.toLowerCase()))
      .size,
    waiting,
    oldestWaitingDays: waiting[0]
      ? Math.max(0, daysBetween(waiting[0].sentOn, today))
      : null,
    confirmedCount: confirmed.length,
    confirmedHours: sum(confirmed),
    averageDaysToConfirm:
      daysToConfirm.length === 0
        ? null
        : Math.round(
            daysToConfirm.reduce((total, days) => total + days, 0) /
              daysToConfirm.length,
          ),
    missing: rows
      .filter(
        (row) =>
          row.status !== "Draft" && row.number && !linked.has(row.number),
      )
      .sort((a, b) => a.issued.localeCompare(b.issued)),
  };
}

function sum(records: TimesheetRecord[]) {
  return (
    Math.round(
      records.reduce((total, record) => total + record.hours, 0) * 100,
    ) / 100
  );
}

/**
 * The month an invoice most likely bills: freelancers invoice a month after it
 * ends, so an invoice issued in the first half of a month is taken to cover
 * the month before. It is only a starting value for the form.
 */
export function likelyMonthFor(issued: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issued)) {
    return "";
  }

  const [year, month, day] = issued.split("-").map(Number);

  if (day > 15) {
    return issued.slice(0, 7);
  }

  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, "0")}`;
}

/** "November 2026" from "2026-11". */
export function monthName(month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return month || "—";
  }

  const [year, monthNumber] = month.split("-").map(Number);

  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

/**
 * Quotes every cell. Free text that would start a formula in a spreadsheet
 * (=, +, -, @) gets a leading apostrophe.
 */
function cell(value: string | number) {
  const text = String(value);
  const safe =
    typeof value !== "number" && /^[=+\-@]/.test(text) ? `'${text}` : text;

  return `"${safe.replace(/"/g, '""')}"`;
}

export function timesheetsToCsv(records: TimesheetRecord[]) {
  const lines = sortRecords(records).map((record) => [
    record.month,
    record.client,
    Number(record.hours.toFixed(2)),
    record.sentOn,
    record.sentTo ?? "",
    TIMESHEET_CHANNEL_LABELS[record.channel],
    record.invoiceNumber ?? "",
    record.confirmedOn ?? "",
    record.note ?? "",
  ]);

  return [
    [
      "Month",
      "Client",
      "Hours",
      "Sent on",
      "Sent to",
      "Sent by",
      "Invoice",
      "Confirmed on",
      "Note",
    ],
    ...lines,
  ]
    .map((line) => line.map(cell).join(","))
    .join("\r\n");
}
