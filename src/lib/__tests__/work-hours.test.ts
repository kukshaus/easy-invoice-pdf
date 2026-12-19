import type { WorkEntry, WorkHours } from "@/app/schema/work-hours";
import { describe, expect, it } from "vitest";
import {
  addMonths,
  entryHours,
  forecastMonths,
  goalFor,
  mergeEntries,
  mondayOf,
  parseSheetRows,
  weeklyRate,
  workMonth,
  workWeeks,
} from "../work-hours";

const entry = (date: string, hours: number, start = "09:00"): WorkEntry => ({
  date,
  start,
  end: "10:00",
  hours,
  description: "Work",
});
const book = (
  entries: WorkEntry[],
  goals: WorkHours["goals"] = {},
): WorkHours => ({ entries, goals, syncedAt: null });

describe("parseSheetRows", () => {
  it("reads rows as copied from the sheet and skips the rest", () => {
    const { entries, unreadable } = parseSheetRows(
      [
        "Period from:\t03.12.2026\tto:",
        "Date\tStart (from)\tFinish (to)\tHours\tDescription of work done",
        "Do. 03.12.2026\t09:00\t09:50\t0,83\tCS audit (KAN-128)",
        "Fr. 04.12.2026\t8:25\t09:25\t1,0\t38 of 45 invoices",
        "Sa. 05.12.2026\t\t\t",
        "\t\tTotal\t1,83",
      ].join("\n"),
    );

    expect(entries).toEqual([
      {
        date: "2026-12-03",
        start: "09:00",
        end: "09:50",
        hours: 0.8333,
        description: "CS audit (KAN-128)",
      },
      {
        date: "2026-12-04",
        start: "08:25",
        end: "09:25",
        hours: 1,
        description: "38 of 45 invoices",
      },
    ]);
    expect(unreadable).toEqual(["Sa. 05.12.2026"]);
  });
});

describe("parseSheetRows with mistakes", () => {
  it("lists impossible rows and keeps the good ones", () => {
    const { entries, unreadable } = parseSheetRows(
      "Mo. 31.02.2026\t09:00\t10:00\t1,0\tA\nDi. 01.12.2026\t09:00\t09:00\t0,0\tB\nMi. 02.12.2026\t09:00\t10:00\t1,0\tC",
    );

    expect(entries.map(({ date }) => date)).toEqual(["2026-12-02"]);
    expect(unreadable).toHaveLength(2);
  });
});

describe("entryHours", () => {
  it("handles midnight and lets a stated figure with a break win", () => {
    expect(entryHours("22:30", "00:30")).toBe(2);
    expect(entryHours("09:00", "13:00", 3.5)).toBe(3.5);
    expect(entryHours("09:00", "09:50", 0.83)).toBe(0.8333);
  });
});

describe("goalFor", () => {
  it("keeps a goal until a later month changes it", () => {
    const goals = {
      "2026-10": { min: 12, max: 20 },
      "2026-12": { min: 5, max: 8 },
    };

    expect(goalFor(goals, "2026-09")).toEqual({ min: 10, max: 15 });
    expect(goalFor(goals, "2026-11")).toEqual({ min: 12, max: 20 });
    expect(goalFor(goals, "2027-01")).toEqual({ min: 5, max: 8 });
  });
});

describe("workWeeks", () => {
  it("starts with the first entry and rates each week", () => {
    const weeks = workWeeks(
      book([
        entry("2026-12-03", 4),
        entry("2026-12-07", 10),
        entry("2026-12-20", 15.5),
      ]),
      "2026-12-20",
    );

    expect(
      weeks.map(({ monday, hours, status }) => [monday, hours, status]),
    ).toEqual([
      ["2026-11-30", 4, "below"],
      ["2026-12-07", 10, "within"],
      ["2026-12-14", 15.5, "above"],
    ]);
    expect(weeks[2].isCurrent).toBe(true);
    expect(weeks[2].days[6]).toEqual({ day: "2026-12-20", hours: 15.5 });
  });

  it("takes the goal of the month that holds the week's Thursday", () => {
    const weeks = workWeeks(
      book([entry("2026-11-30", 4)], { "2026-12": { min: 1, max: 4 } }),
      "2026-12-01",
    );

    expect(weeks[0].status).toBe("within");
  });

  it("finds the Monday across a year", () => {
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
  });
});

describe("workMonth", () => {
  it("compares hours with the share of the goal up to today", () => {
    const month = workMonth(
      book([entry("2026-12-01", 10), entry("2026-12-14", 14)]),
      "2026-12",
      "2026-12-14",
    );

    expect(month.expected).toEqual({ min: 20, max: 30 });
    expect(month.status).toBe("within");
    expect(month.projected).toBe(53.14);
    expect(month.running).toHaveLength(14);
    expect(month.running[12]).toBe(10);
    expect(month.running[13]).toBe(24);
  });
});

describe("mergeEntries", () => {
  it("replaces only the days between the first and last new entry", () => {
    const merged = mergeEntries(
      [entry("2026-12-02", 1), entry("2026-12-04", 2), entry("2026-12-09", 3)],
      [entry("2026-12-03", 5), entry("2026-12-05", 6)],
    );

    expect(merged.map(({ date, hours }) => [date, hours])).toEqual([
      ["2026-12-02", 1],
      ["2026-12-03", 5],
      ["2026-12-05", 6],
      ["2026-12-09", 3],
    ]);
  });
});

describe("weeklyRate", () => {
  it("counts the first month from the first entry", () => {
    const data = book([entry("2026-07-25", 4), entry("2026-08-03", 31)]);

    expect(weeklyRate(data, "2026-07", "2026-12-14")).toBe(4);
    expect(weeklyRate(data, "2026-08", "2026-12-14")).toBe(7);
    expect(weeklyRate(data, "2027-01", "2026-12-14")).toBeNull();
  });
});

describe("forecastMonths", () => {
  it("carries the average on, with the slowest and busiest four weeks", () => {
    // Mondays: four weeks of 7 hours, then four of 14; this week is left out
    const forecast = forecastMonths(
      book([
        ...["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09"].map((day) =>
          entry(day, 7),
        ),
        ...["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"].map((day) =>
          entry(day, 14),
        ),
        entry("2026-12-14", 20),
      ]),
      "2026-12-15",
    );

    expect(forecast).toMatchObject({
      weeks: 8,
      average: 10.5,
      low: 7,
      high: 14,
    });
    expect(forecast?.months.map(({ month }) => month)).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
    // 34 h entered in December, then 17 days at 10.5 h a week
    expect(forecast?.months[0]).toMatchObject({ worked: 34, hours: 59.5 });
    expect(forecast?.months[2]).toMatchObject({
      hours: 42,
      low: 28,
      high: 56,
      target: { min: 40, max: 60 },
    });
  });

  it("treats days after the last entry as not entered, not as 0 hours", () => {
    const entries = [
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
    ].map((day) => entry(day, 7));
    const early = forecastMonths(book(entries), "2026-11-30");
    const late = forecastMonths(book(entries), "2027-01-20");

    expect(early?.average).toBe(7);
    expect(late?.average).toBe(7);
    expect(late?.months[0]).toMatchObject({ month: "2026-11", hours: 35 });
    expect(late?.months[late.months.length - 1].month).toBe("2027-04");

    // The next entry turns the weeks in between into real weeks off
    const back = forecastMonths(
      book([...entries, entry("2027-01-11", 7)]),
      "2027-01-20",
    );

    expect(back?.average).toBeLessThan(7);
  });

  it("gives nothing before four weeks are finished", () => {
    expect(
      forecastMonths(book([entry("2026-12-01", 7)]), "2026-12-15"),
    ).toBeNull();
  });

  it("steps months across a year", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
});
