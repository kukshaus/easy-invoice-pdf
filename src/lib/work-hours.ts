import {
  workEntrySchema,
  type WeeklyGoal,
  type WorkEntry,
  type WorkHours,
} from "@/app/schema/work-hours";

/**
 * Worked hours against a weekly goal, with no React and no I/O. Days are
 * YYYY-MM-DD strings and months YYYY-MM. Weeks run Monday to Sunday.
 */

/** Used until a goal is set. */
export const DEFAULT_WEEKLY_GOAL: WeeklyGoal = { min: 10, max: 15 };

const DAY_MS = 86_400_000;
const round2 = (value: number) => Math.round(value * 100) / 100;

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);

export function addDays(day: string, count: number) {
  return new Date(toTime(day) + count * DAY_MS).toISOString().slice(0, 10);
}

export function mondayOf(day: string) {
  return addDays(day, -((new Date(toTime(day)).getUTCDay() + 6) % 7));
}

export function daysInMonth(month: string) {
  const [year, number] = month.split("-").map(Number);

  return new Date(Date.UTC(year, number, 0)).getUTCDate();
}

/** The goal of a month: its own, else the latest one set before it. */
export function goalFor(goals: WorkHours["goals"], month: string): WeeklyGoal {
  const latest = Object.keys(goals)
    .filter((key) => key <= month)
    .sort()
    .pop();

  return latest ? goals[latest] : DEFAULT_WEEKLY_GOAL;
}

/** A week across two months belongs to the month that holds its Thursday. */
export function monthOfWeek(monday: string) {
  return addDays(monday, 3).slice(0, 7);
}

/**
 * Hours of one entry from its times; an end before the start is past midnight.
 * A stated figure wins when it differs by more than rounding, e.g. for a break.
 */
export function entryHours(start: string, end: string, stated?: number) {
  const minutes = (time: string) => {
    const [hour, minute] = time.split(":").map(Number);

    return hour * 60 + minute;
  };
  const worked = ((minutes(end) - minutes(start) + 1440) % 1440) / 60;

  // Four decimals, so that adding up entries gives the same total as the sheet
  return stated !== undefined && Math.abs(stated - worked) > 0.011
    ? stated
    : Math.round(worked * 10_000) / 10_000;
}

function sum(entries: WorkEntry[]) {
  return round2(entries.reduce((total, entry) => total + entry.hours, 0));
}

export type GoalStatus = "below" | "within" | "above";

export function goalStatus(hours: number, goal: WeeklyGoal): GoalStatus {
  return hours < round2(goal.min)
    ? "below"
    : hours > round2(goal.max)
      ? "above"
      : "within";
}

export interface WorkWeek {
  monday: string;
  hours: number;
  goal: WeeklyGoal;
  status: GoalStatus;
  /** The week `today` is in: it can still change. */
  isCurrent: boolean;
  days: { day: string; hours: number }[];
  entries: WorkEntry[];
}

/** The last `count` weeks up to today, but none before the first entry. */
export function workWeeks(
  data: WorkHours,
  today: string,
  count = 12,
): WorkWeek[] {
  const entries = [...data.entries].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
  );
  const current = mondayOf(today);
  const first = entries[0] ? mondayOf(entries[0].date) : current;
  const weeks: WorkWeek[] = [];

  for (let index = count - 1; index >= 0; index--) {
    const monday = addDays(current, -7 * index);

    if (monday < first && monday !== current) {
      continue;
    }

    const inWeek = entries.filter((entry) => mondayOf(entry.date) === monday);
    const hours = sum(inWeek);
    const goal = goalFor(data.goals, monthOfWeek(monday));

    weeks.push({
      monday,
      hours,
      goal,
      status: goalStatus(hours, goal),
      isCurrent: monday === current,
      days: Array.from({ length: 7 }, (_, offset) => {
        const day = addDays(monday, offset);

        return { day, hours: sum(inWeek.filter(({ date }) => date === day)) };
      }),
      entries: inWeek,
    });
  }

  return weeks;
}

export interface WorkMonth {
  month: string;
  goal: WeeklyGoal;
  hours: number;
  /** The weekly goal spread over the days of the month. */
  target: WeeklyGoal;
  /** The part of the target that falls up to today (or the month's end). */
  expected: WeeklyGoal;
  status: GoalStatus;
  days: number;
  elapsedDays: number;
  isCurrent: boolean;
  /** Where the month ends at the pace so far. */
  projected: number;
  /** Hours added up, one figure per elapsed day. */
  running: number[];
}

export function workMonth(
  data: WorkHours,
  month: string,
  today: string,
): WorkMonth {
  const goal = goalFor(data.goals, month);
  const days = daysInMonth(month);
  const isCurrent = today.startsWith(month);
  const elapsedDays = isCurrent
    ? Number(today.slice(8))
    : month < today.slice(0, 7)
      ? days
      : 0;
  const inMonth = data.entries.filter((entry) => entry.date.startsWith(month));
  const share = (count: number) => ({
    min: round2((goal.min / 7) * count),
    max: round2((goal.max / 7) * count),
  });
  const hours = sum(inMonth);
  const expected = share(elapsedDays);

  return {
    month,
    goal,
    hours,
    target: share(days),
    expected,
    status: goalStatus(hours, expected),
    days,
    elapsedDays,
    isCurrent,
    projected: elapsedDays ? round2((hours / elapsedDays) * days) : 0,
    running: Array.from({ length: elapsedDays }, (_, index) =>
      sum(inMonth.filter((entry) => Number(entry.date.slice(8)) <= index + 1)),
    ),
  };
}

/** Months that hold entries, plus the current one, newest first. */
export function monthsWithWork(data: WorkHours, today: string) {
  return [
    ...new Set([
      today.slice(0, 7),
      ...data.entries.map((entry) => entry.date.slice(0, 7)),
    ]),
  ].sort((a, b) => b.localeCompare(a));
}

/** The first and last day covered by a set of entries. */
export function entriesWindow(entries: WorkEntry[]) {
  const days = entries.map((entry) => entry.date).sort();

  return { from: days[0], to: days[days.length - 1] };
}

/**
 * Takes over entries from the sheet. Everything stored between their first and
 * last day is replaced, so rows corrected or removed in the sheet follow.
 */
export function mergeEntries(stored: WorkEntry[], incoming: WorkEntry[]) {
  const { from, to } = entriesWindow(incoming);

  return [
    ...stored.filter((entry) => entry.date < from || entry.date > to),
    ...incoming,
  ].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start),
  );
}

// "Di. 15.12.2026" or "2026-12-15", then start, finish, hours, description
const ROW =
  /^\s*"?(?:\p{L}{2,}\.?,?\s*)?(?:(\d{1,2})\.(\d{1,2})\.(\d{4})|(\d{4})-(\d{2})-(\d{2}))\b(.*)$/u;
const TIMES =
  /^\s*(\d{1,2}:\d{2})(?::\d{2})?\s+(\d{1,2}:\d{2})(?::\d{2})?(?:\s+(\d{1,2}(?:[.,]\d+)?)(?=\s|$))?\s*(.*)$/;

/** Reads rows of the sheet. Rows with a date that cannot be used are listed. */
export function parseSheetRows(text: string) {
  const entries: WorkEntry[] = [];
  const unreadable: string[] = [];

  for (const line of text.split(/\r?\n/)) {
    const row = ROW.exec(line);

    if (!row) {
      continue;
    }

    const date = row[3]
      ? `${row[3]}-${row[2].padStart(2, "0")}-${row[1].padStart(2, "0")}`
      : `${row[4]}-${row[5]}-${row[6]}`;
    const times = TIMES.exec(row[7]);

    if (!times) {
      unreadable.push(line.trim());
      continue;
    }

    const start = times[1].padStart(5, "0");
    const end = times[2].padStart(5, "0");

    const entry = workEntrySchema.safeParse({
      date,
      start,
      end,
      hours: entryHours(
        start,
        end,
        times[3] ? Number(times[3].replace(",", ".")) : undefined,
      ),
      description: times[4].replace(/^"|"$/g, "").trim().slice(0, 1500),
    });

    if (entry.success) {
      entries.push(entry.data);
    } else {
      unreadable.push(line.trim());
    }
  }

  return { entries, unreadable };
}

export function addMonths(month: string, count: number) {
  const [year, number] = month.split("-").map(Number);

  return new Date(Date.UTC(year, number - 1 + count, 1))
    .toISOString()
    .slice(0, 7);
}

/**
 * Hours per week in a month. The month of the first entry counts from that
 * entry on. Null when no day of it has passed.
 */
export function weeklyRate(data: WorkHours, month: string, today: string) {
  const { hours, elapsedDays } = workMonth(data, month, today);
  const first = data.entries.map((entry) => entry.date).sort()[0];
  const days = first?.startsWith(month)
    ? elapsedDays - Number(first.slice(8)) + 1
    : elapsedDays;

  return days > 0 ? (hours / days) * 7 : null;
}

export interface MonthForecast {
  month: string;
  /** Hours entered already; the rest of `hours` is predicted. */
  worked: number;
  hours: number;
  low: number;
  high: number;
  target: WeeklyGoal;
}

export interface Forecast {
  /** Finished weeks the forecast is based on. */
  weeks: number;
  /** Average hours per week in them, and in their slowest and busiest 4 in a row. */
  average: number;
  low: number;
  high: number;
  /** From the month of the last entry to `count` months after the current one. */
  months: MonthForecast[];
}

const FORECAST_WEEKS = 12;
const RANGE_WEEKS = 4;

/**
 * Entered hours, plus the recent weekly average for every day after the last
 * entry. Days after it count as not entered yet, not as 0 hours; a real break
 * starts to count with the first entry after it. There is deliberately no
 * trend: a few uneven months are too little to tell one from chance.
 * Null until there are enough finished weeks.
 */
export function forecastMonths(
  data: WorkHours,
  today: string,
  count = 3,
): Forecast | null {
  const lastEntry = data.entries
    .map((entry) => entry.date)
    .filter((date) => date <= today)
    .sort()
    .pop();

  if (!lastEntry) {
    return null;
  }

  const gapWeeks =
    (toTime(mondayOf(today)) - toTime(mondayOf(lastEntry))) / (7 * DAY_MS);
  const hours = workWeeks(data, today, FORECAST_WEEKS + 1 + gapWeeks)
    .filter((week) => !week.isCurrent && week.monday <= lastEntry)
    .slice(-FORECAST_WEEKS)
    .map((week) => week.hours);

  if (hours.length < RANGE_WEEKS) {
    return null;
  }

  const mean = (values: number[]) =>
    values.reduce((total, value) => total + value, 0) / values.length;
  const stretches = hours
    .slice(RANGE_WEEKS - 1)
    .map((_, index) => mean(hours.slice(index, index + RANGE_WEEKS)));
  const average = mean(hours);
  const low = Math.min(...stretches);
  const high = Math.max(...stretches);
  const months: MonthForecast[] = [];
  const end = addMonths(today.slice(0, 7), count);

  for (
    let month = lastEntry.slice(0, 7);
    month <= end;
    month = addMonths(month, 1)
  ) {
    const item = workMonth(data, month, today);
    const entered = lastEntry.startsWith(month)
      ? Number(lastEntry.slice(8))
      : 0;
    const weeks = (item.days - entered) / 7;

    months.push({
      month,
      worked: item.hours,
      hours: round2(item.hours + average * weeks),
      low: round2(item.hours + low * weeks),
      high: round2(item.hours + high * weeks),
      target: item.target,
    });
  }

  return {
    weeks: hours.length,
    average: round2(average),
    low: round2(low),
    high: round2(high),
    months,
  };
}
