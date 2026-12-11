import { describe, expect, it } from "vitest";
import { buildTimesheet, formatHours, formatRowDate } from "../timesheet/model";

const entry = (date: string, start: string, end: string, hours?: number) => ({
  date,
  start,
  end,
  description: "work",
  hours,
});

describe("buildTimesheet", () => {
  it("derives hours from the clock, rounds to two decimals and sums them", () => {
    const sheet = buildTimesheet({
      entries: [
        entry("2026-11-12", "07:00", "07:55"),
        entry("2026-11-02", "08:45", "10:15"),
        entry("2026-11-17", "09:55", "10:10"),
      ],
    });

    expect(sheet.rows.map((row) => row.hours)).toEqual([1.5, 0.92, 0.25]);
    expect(sheet.totalHours).toBe(2.67);
    expect(sheet.warnings).toEqual([]);
  });

  it("sorts rows by date and start time and pads single-digit hours", () => {
    const sheet = buildTimesheet({
      entries: [
        entry("2026-11-03", "17:00", "18:00"),
        entry("2026-11-03", "9:00", "10:00"),
        entry("2026-11-02", "12:00", "13:00"),
      ],
    });

    expect(sheet.rows.map((row) => `${row.date} ${row.start}`)).toEqual([
      "2026-11-02 12:00",
      "2026-11-03 09:00",
      "2026-11-03 17:00",
    ]);
  });

  it("runs the period over the whole month, stretched by entries outside it", () => {
    const sheet = buildTimesheet({
      month: "2026-11",
      entries: [
        entry("2026-11-02", "08:00", "09:00"),
        entry("2026-12-02", "08:00", "09:00"),
      ],
    });

    expect(sheet.periodStart).toBe("2026-11-01");
    expect(sheet.periodEnd).toBe("2026-12-02");

    const early = buildTimesheet({
      month: "2026-09",
      entries: [
        entry("2026-08-31", "08:00", "09:00"),
        entry("2026-09-10", "08:00", "09:00"),
      ],
    });

    expect(early.periodStart).toBe("2026-08-31");
    expect(early.periodEnd).toBe("2026-09-30");
  });

  it("files the sheet under the month with the most hours when none is given", () => {
    const sheet = buildTimesheet({
      entries: [
        entry("2026-11-02", "08:00", "12:00"),
        entry("2026-12-01", "08:00", "09:00"),
      ],
    });

    expect(sheet.month).toBe("2026-11");
  });

  it("warns about overlaps, duplicates and rows outside an explicit period", () => {
    const sheet = buildTimesheet({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      entries: [
        entry("2026-11-04", "06:15", "07:45"),
        entry("2026-11-04", "07:30", "11:30"),
        entry("2026-11-05", "09:00", "10:00"),
        entry("2026-11-05", "09:00", "10:00"),
        entry("2026-12-01", "09:00", "10:00"),
      ],
    });

    expect(sheet.warnings).toEqual([
      "2026-11-04: 06:15-07:45 overlaps 07:30-11:30.",
      "2026-11-05: 09:00-10:00 appears twice. Check for a duplicate row.",
      "2026-12-01 lies outside the period 2026-11-01 to 2026-11-30.",
    ]);
  });

  it("uses given hours over the clock and says so", () => {
    const sheet = buildTimesheet({
      entries: [entry("2026-11-02", "09:00", "13:00", 3.5)],
    });

    expect(sheet.totalHours).toBe(3.5);
    expect(sheet.warnings).toHaveLength(1);
  });

  it("rejects dates and times that do not exist", () => {
    expect(() =>
      buildTimesheet({ entries: [entry("2026-02-30", "09:00", "10:00")] }),
    ).toThrow(/not YYYY-MM-DD/);

    expect(() =>
      buildTimesheet({ entries: [entry("2026-02-03", "9am", "10:00")] }),
    ).toThrow(/not HH:MM/);

    expect(() =>
      buildTimesheet({ entries: [entry("2026-02-03", "09:00", "09:00")] }),
    ).toThrow(/both 09:00/);

    expect(() => buildTimesheet({ entries: [] })).toThrow(/at least one/);
  });
});

describe("formatting", () => {
  it("prints hours the way the earlier sheets do", () => {
    expect(formatHours(1.5)).toBe("1,5");
    expect(formatHours(1)).toBe("1,0");
    expect(formatHours(0.92)).toBe("0,92");
    expect(formatHours(29.42)).toBe("29,42");
    expect(formatHours(0.25, ".")).toBe("0.25");
  });

  it("prints the weekday in front of the date", () => {
    expect(formatRowDate("2026-11-02", "de")).toBe("Mo. 02.11.2026");
    expect(formatRowDate("2026-11-07", "de")).toBe("Sa. 07.11.2026");
    expect(formatRowDate("2026-11-08", "en")).toBe("Sun 08.11.2026");
  });
});
