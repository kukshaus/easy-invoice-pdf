import dayjs from "dayjs";

/**
 * Pure timesheet logic: no I/O and no PDF code, so it can be unit tested and
 * reused by both the timesheet tool and the invoice tool.
 */

export interface TimesheetEntryInput {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, 24h */
  start: string;
  /** HH:MM, 24h */
  end: string;
  description: string;
  /** Overrides the hours derived from start/end, e.g. to subtract a break */
  hours?: number;
}

export interface TimesheetRow {
  date: string;
  start: string;
  end: string;
  hours: number;
  description: string;
}

export interface Timesheet {
  /** YYYY-MM, the month this sheet is filed under */
  month: string;
  periodStart: string;
  periodEnd: string;
  rows: TimesheetRow[];
  totalHours: number;
  warnings: string[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

const round2 = (value: number) => Math.round(value * 100) / 100;

export function isIsoDate(value: string) {
  return ISO_DATE.test(value) && dayjs(value).format("YYYY-MM-DD") === value;
}

function toMinutes(time: string, field: string, date: string) {
  const match = TIME.exec(time.trim());

  if (!match) {
    throw new Error(
      `Entry ${date}: ${field} time "${time}" is not HH:MM (24h).`,
    );
  }

  return Number(match[1]) * 60 + Number(match[2]);
}

const pad = (time: string) => time.trim().padStart(5, "0");

/** The month holding the most hours; ties go to the earlier month */
function dominantMonth(rows: TimesheetRow[]) {
  const hoursByMonth = new Map<string, number>();

  for (const row of rows) {
    const month = row.date.slice(0, 7);

    hoursByMonth.set(month, (hoursByMonth.get(month) ?? 0) + row.hours);
  }

  return [...hoursByMonth.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0][0];
}

function findOverlaps(rows: TimesheetRow[]) {
  const warnings: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];

      if (a.date !== b.date) continue;

      if (a.start === b.start && a.end === b.end) {
        warnings.push(
          `${a.date}: ${a.start}-${a.end} appears twice. Check for a duplicate row.`,
        );
      } else if (a.start < b.end && b.start < a.end) {
        warnings.push(
          `${a.date}: ${a.start}-${a.end} overlaps ${b.start}-${b.end}.`,
        );
      }
    }
  }

  return warnings;
}

export function buildTimesheet({
  entries,
  month,
  periodStart,
  periodEnd,
}: {
  entries: TimesheetEntryInput[];
  month?: string;
  periodStart?: string;
  periodEnd?: string;
}): Timesheet {
  if (entries.length === 0) {
    throw new Error("A timesheet needs at least one entry.");
  }

  if (month !== undefined && !ISO_MONTH.test(month)) {
    throw new Error(`Month "${month}" is not YYYY-MM.`);
  }

  for (const [name, value] of [
    ["periodStart", periodStart],
    ["periodEnd", periodEnd],
  ] as const) {
    if (value !== undefined && !isIsoDate(value)) {
      throw new Error(`${name} "${value}" is not a valid YYYY-MM-DD date.`);
    }
  }

  const warnings: string[] = [];

  const rows = entries
    .map((entry): TimesheetRow => {
      if (!isIsoDate(entry.date)) {
        throw new Error(`Entry date "${entry.date}" is not YYYY-MM-DD.`);
      }

      const start = toMinutes(entry.start, "start", entry.date);
      let end = toMinutes(entry.end, "end", entry.date);

      if (end === start) {
        throw new Error(
          `Entry ${entry.date}: start and end are both ${entry.start}.`,
        );
      }

      if (end < start) {
        end += 24 * 60;
        warnings.push(
          `${entry.date}: ${entry.start}-${entry.end} runs past midnight; counted as ${round2((end - start) / 60)} h.`,
        );
      }

      const derived = round2((end - start) / 60);

      if (entry.hours !== undefined && entry.hours <= 0) {
        throw new Error(`Entry ${entry.date}: hours must be positive.`);
      }

      const hours = entry.hours === undefined ? derived : round2(entry.hours);

      if (hours !== derived) {
        warnings.push(
          `${entry.date}: ${entry.start}-${entry.end} is ${derived} h by the clock, but ${hours} h was given. Using ${hours}.`,
        );
      }

      const description = entry.description.trim();

      if (!description) {
        warnings.push(
          `${entry.date}: ${entry.start}-${entry.end} has no description.`,
        );
      }

      return {
        date: entry.date,
        start: pad(entry.start),
        end: pad(entry.end),
        hours,
        description,
      };
    })
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
    );

  warnings.push(...findOverlaps(rows));

  const sheetMonth = month ?? dominantMonth(rows);
  const first = rows[0].date;
  const last = rows[rows.length - 1].date;
  const monthStart = `${sheetMonth}-01`;
  const monthEnd = dayjs(monthStart).endOf("month").format("YYYY-MM-DD");

  // Previous sheets run from the 1st (or an earlier first entry) to the end of
  // the month (or a later last entry), e.g. 01.11.2026 to 02.12.2026.
  const from = periodStart ?? (first < monthStart ? first : monthStart);
  const to = periodEnd ?? (last > monthEnd ? last : monthEnd);

  if (from > to) {
    throw new Error(`Period start ${from} is after period end ${to}.`);
  }

  for (const row of rows) {
    if (row.date < from || row.date > to) {
      warnings.push(`${row.date} lies outside the period ${from} to ${to}.`);
    }
  }

  return {
    month: sheetMonth,
    periodStart: from,
    periodEnd: to,
    rows,
    totalHours: round2(rows.reduce((sum, row) => sum + row.hours, 0)),
    warnings,
  };
}

const WEEKDAYS = {
  de: ["So.", "Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa."],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
} as const;

export type WeekdayLanguage = keyof typeof WEEKDAYS;

/** "Mo. 02.11.2026" */
export function formatRowDate(date: string, language: WeekdayLanguage) {
  const parsed = dayjs(date);

  return `${WEEKDAYS[language][parsed.day()]} ${parsed.format("DD.MM.YYYY")}`;
}

/** "01.11.2026" */
export function formatPeriodDate(date: string) {
  return dayjs(date).format("DD.MM.YYYY");
}

/** 1.5 -> "1,5", 1 -> "1,0", 0.92 -> "0,92": as the previous sheets print it */
export function formatHours(hours: number, decimalSeparator = ",") {
  const fixed = hours.toFixed(2);
  const trimmed = fixed.endsWith("0") ? fixed.slice(0, -1) : fixed;

  return trimmed.replace(".", decimalSeparator);
}
