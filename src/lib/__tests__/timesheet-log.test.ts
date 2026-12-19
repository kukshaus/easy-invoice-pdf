import {
  timesheetRecordInputSchema,
  type TimesheetRecord,
} from "@/app/schema/timesheet-record";
import type { LedgerRow } from "@/lib/invoice-ledger";
import { describe, expect, it } from "vitest";
import {
  likelyMonthFor,
  monthName,
  sortRecords,
  timesheetSummary,
  timesheetsToCsv,
} from "../timesheet-log";
import { cleanFileName, readTimesheet } from "../timesheet-pdf-read";

const TODAY = "2026-12-14";

function record(overrides: Partial<TimesheetRecord> = {}): TimesheetRecord {
  return {
    id: "r1",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
    month: "2026-11",
    client: "Acme",
    hours: 40,
    sentOn: "2026-12-01",
    channel: "email",
    ...overrides,
  };
}

function row(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: "i1",
    number: "1/12-2026",
    buyer: "Acme",
    issued: "2026-12-01",
    status: "Open",
    ...overrides,
  } as LedgerRow;
}

describe("timesheetSummary", () => {
  it("counts what was sent this year and leaves other years out", () => {
    const summary = timesheetSummary(
      [
        record({ id: "a", hours: 40.25 }),
        record({ id: "b", hours: 10.5, client: "acme" }),
        record({ id: "c", hours: 99, sentOn: "2025-12-30" }),
      ],
      [],
      TODAY,
    );

    expect(summary.sentCount).toBe(2);
    expect(summary.sentHours).toBe(50.75);
    expect(summary.clientCount).toBe(1);
  });

  it("lists unconfirmed timesheets longest waiting first", () => {
    const summary = timesheetSummary(
      [
        record({ id: "new", sentOn: "2026-12-10" }),
        record({ id: "old", sentOn: "2026-11-02" }),
        record({ id: "done", confirmedOn: "2026-12-03" }),
      ],
      [],
      TODAY,
    );

    expect(summary.waiting.map((entry) => entry.id)).toEqual(["old", "new"]);
    expect(summary.oldestWaitingDays).toBe(42);
    expect(summary.confirmedCount).toBe(1);
    expect(summary.confirmedHours).toBe(40);
  });

  it("averages the days from sending to confirmation", () => {
    const summary = timesheetSummary(
      [
        record({ id: "a", sentOn: "2026-12-01", confirmedOn: "2026-12-03" }),
        record({ id: "b", sentOn: "2026-12-01", confirmedOn: "2026-12-07" }),
      ],
      [],
      TODAY,
    );

    expect(summary.averageDaysToConfirm).toBe(4);
    expect(summary.oldestWaitingDays).toBeNull();
  });

  it("has no average while nothing is confirmed", () => {
    expect(
      timesheetSummary([record()], [], TODAY).averageDaysToConfirm,
    ).toBeNull();
  });

  it("finds sent invoices without a timesheet, oldest first, skipping drafts", () => {
    const summary = timesheetSummary(
      [record({ invoiceNumber: "1/12-2026" })],
      [
        row({ id: "linked", number: "1/12-2026" }),
        row({ id: "late", number: "2/12-2026", issued: "2026-12-05" }),
        row({ id: "early", number: "1/11-2026", issued: "2026-11-03" }),
        row({ id: "draft", number: "3/12-2026", status: "Draft" }),
      ],
      TODAY,
    );

    expect(summary.missing.map((entry) => entry.id)).toEqual(["early", "late"]);
  });
});

describe("sortRecords", () => {
  it("puts the most recently sent first", () => {
    const sorted = sortRecords([
      record({ id: "a", sentOn: "2026-10-01" }),
      record({ id: "b", sentOn: "2026-12-01" }),
      record({
        id: "c",
        sentOn: "2026-12-01",
        createdAt: "2026-12-02T08:00:00.000Z",
      }),
    ]);

    expect(sorted.map((entry) => entry.id)).toEqual(["c", "b", "a"]);
  });
});

describe("likelyMonthFor", () => {
  it("takes the month before for an invoice issued early in a month", () => {
    expect(likelyMonthFor("2026-12-03")).toBe("2026-11");
    expect(likelyMonthFor("2026-01-10")).toBe("2025-12");
  });

  it("takes the same month for an invoice issued late in a month", () => {
    expect(likelyMonthFor("2026-11-30")).toBe("2026-11");
  });

  it("is empty for a date it cannot read", () => {
    expect(likelyMonthFor("")).toBe("");
  });
});

describe("monthName", () => {
  it("writes the month out", () => {
    expect(monthName("2026-11")).toBe("November 2026");
  });
});

describe("timesheetsToCsv", () => {
  it("guards free text against spreadsheet formulas and escapes quotes", () => {
    const csv = timesheetsToCsv([
      record({ client: '=HYPERLINK("x")', note: "-5 hours", hours: 7.5 }),
    ]);
    const line = csv.split("\r\n")[1];

    expect(line).toContain('"\'=HYPERLINK(""x"")"');
    expect(line).toContain('"\'-5 hours"');
    expect(line).toContain('"7.5"');
  });
});

describe("timesheetRecordInputSchema", () => {
  const valid = {
    month: "2026-11",
    client: " Acme ",
    hours: 40,
    sentOn: "2026-12-01",
    channel: "email",
  };

  it("trims text and drops empty optional fields", () => {
    const parsed = timesheetRecordInputSchema.parse({
      ...valid,
      sentTo: "  ",
      note: " ok ",
    });

    expect(parsed.client).toBe("Acme");
    expect(parsed.sentTo).toBeUndefined();
    expect(parsed.note).toBe("ok");
  });

  it("rejects days and months that do not exist, and negative hours", () => {
    const bad = [
      { ...valid, sentOn: "2026-02-31" },
      { ...valid, month: "2026-13" },
      { ...valid, hours: -1 },
      { ...valid, client: "  " },
      { ...valid, channel: "fax" },
    ];

    for (const input of bad) {
      expect(timesheetRecordInputSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("readTimesheet", () => {
  const known = ["Gogoprint Pte. Ltd.", "Acme"];

  it("reads month, total and client from a generated timesheet", () => {
    const reading = readTimesheet({
      text: "Gogoprint Pte. Ltd.\n2 Venture Drive\nPeriod from: 01.11.2026 to: 30.11.2026\nMo 02.11.2026 09:00 12:00 3,00 Work\nDi 03.11.2026 09:00 10:00 1,00 Work\nTotal 29,42\nContractor signature:",
      fileName: "Gogoprint_Working_Hours - Nov26.pdf",
      knownClients: known,
    });

    expect(reading).toEqual({
      month: "2026-11",
      hours: 29.42,
      client: "Gogoprint Pte. Ltd.",
    });
  });

  it("takes the month most dates fall in and a total glued to its label", () => {
    const reading = readTimesheet({
      text: "Period: 27.07.2026 to 03.08.2026\nTue 28.07.2026 10:00 12:00 2.0\nWed 29.07.2026 08:00 12:00 4.0\nSun 02.08.2026 22:00 23:24 1.4\nTotal9.4",
      fileName: "sheet.pdf",
      knownClients: [],
    });

    expect(reading.month).toBe("2026-07");
    expect(reading.hours).toBe(9.4);
    expect(reading.client).toBe("Period: 27.07.2026 to 03.08.2026");
  });

  it("falls back to the file name for a scan without text", () => {
    expect(
      readTimesheet({
        text: "",
        fileName: "Gogoprint_timesheet_August_2026_signed_both.pdf",
        knownClients: known,
      }),
    ).toEqual({ month: "2026-08", hours: null, client: "Gogoprint Pte. Ltd." });
  });

  it("gives nothing when neither text nor name says anything", () => {
    expect(
      readTimesheet({ text: "", fileName: "scan0001.pdf", knownClients: [] }),
    ).toEqual({ month: null, hours: null, client: null });
  });
});

describe("cleanFileName", () => {
  it("removes path parts, quotes and control characters", () => {
    expect(cleanFileName('../..\\etc/"pass\nwd".pdf')).toBe(
      ".._.._etc_passwd.pdf",
    );
    expect(cleanFileName("  ")).toBe("timesheet.pdf");
  });
});
