import { costInputSchema, type Cost } from "@/app/schema/costs";
import type { WorkHours } from "@/app/schema/work-hours";
import { describe, expect, it } from "vitest";
import { convert, costInMonth, marginBook, parseEcbRates } from "../costs";
import type { LedgerRow } from "../invoice-ledger";
import { addDays } from "../work-hours";

const rates = { day: "2026-12-18", perEuro: { EUR: 1, USD: 1.25, HUF: 400 } };

const cost = (change: Partial<Cost> = {}): Cost => ({
  id: "5f0c7a52-6a0e-4a52-9a55-0f3d8c3c1a11",
  name: "Claude",
  category: "ai",
  amountCents: 20_000,
  currency: "EUR",
  every: "month",
  from: "2026-10",
  share: 100,
  ...change,
});

const invoice = (change: Partial<LedgerRow>) =>
  ({
    status: "Paid",
    currency: "USD",
    hours: 0,
    cents: 0,
    differenceCents: null,
    ...change,
  }) as LedgerRow;

/** Two hours every day. */
const work = (from: string, to: string): WorkHours => {
  const entries: WorkHours["entries"] = [];

  for (let day = from; day <= to; day = addDays(day, 1)) {
    entries.push({
      date: day,
      start: "09:00",
      end: "11:00",
      hours: 2,
      description: "Work",
    });
  }

  return { entries, goals: {}, syncedAt: null };
};

describe("parseEcbRates", () => {
  it("reads the day and the rates, and refuses anything else", () => {
    expect(
      parseEcbRates(
        "<Cube time='2026-12-18'><Cube currency='USD' rate='1.0704'/><Cube currency='HUF' rate='365.70'/></Cube>",
      ),
    ).toEqual({
      day: "2026-12-18",
      perEuro: { EUR: 1, USD: 1.0704, HUF: 365.7 },
    });
    expect(parseEcbRates("<html>Not available</html>")).toBeNull();
  });
});

describe("convert", () => {
  it("goes through the euro, and says when a rate is missing", () => {
    expect(convert(40_000, "HUF", "USD", rates)).toBeCloseTo(125);
    expect(convert(100, "USD", "USD", null)).toBe(100);
    expect(convert(100, "THB", "USD", rates)).toBeNull();
  });
});

describe("costInMonth", () => {
  it("counts a monthly cost from its first to its last month", () => {
    const ended = cost({ until: "2026-11" });

    expect(
      ["2026-09", "2026-10", "2026-11", "2026-12"].map((month) =>
        costInMonth(ended, month),
      ),
    ).toEqual([0, 20_000, 20_000, 0]);
  });

  it("spreads a yearly cost, counts a one-off once, and takes the work part", () => {
    expect(
      costInMonth(cost({ every: "year", amountCents: 12_000 }), "2027-03"),
    ).toBe(1000);
    expect(costInMonth(cost({ every: "once" }), "2026-10")).toBe(20_000);
    expect(costInMonth(cost({ every: "once" }), "2026-11")).toBe(0);
    expect(costInMonth(cost({ share: 25 }), "2026-10")).toBe(5000);
    expect(costInMonth(cost({ share: 0 }), "2026-10")).toBe(0);
  });
});

describe("costInputSchema", () => {
  it("refuses an end before the start and an amount of nothing", () => {
    expect(costInputSchema.safeParse(cost({ until: "2026-09" })).success).toBe(
      false,
    );
    expect(costInputSchema.safeParse(cost({ amountCents: 0 })).success).toBe(
      false,
    );
  });
});

describe("marginBook", () => {
  const input = {
    rows: [
      invoice({ issued: "2026-10-02", cents: 272_000, hours: 68 }),
      invoice({
        issued: "2026-11-03",
        cents: 248_000,
        hours: 62,
        differenceCents: -1500,
      }),
      invoice({ issued: "2026-12-05", cents: 999, status: "Draft" }),
    ],
    work: work("2026-08-28", "2026-12-10"),
    costs: [cost()],
    taxPercent: 20,
    rates,
    currency: "USD",
    today: "2026-12-10",
  };

  it("sets an invoice against the costs of the month it bills", () => {
    const { months, rate } = marginBook(input);
    const october = months.find(({ month }) => month === "2026-10");

    expect(rate).toBe(4000);
    // 200 EUR are 250 USD, plus 15 USD that never arrived
    expect(october).toMatchObject({
      kind: "invoiced",
      earned: 248_000,
      costs: 26_500,
      lost: 1500,
      left: 221_500,
      tax: 44_300,
    });
  });

  it("does not count hours twice that a later invoice has billed", () => {
    const { months } = marginBook(input);

    // August was worked but has no invoice of its own: it is in September's
    expect(months[0].month).toBe("2026-09");
  });

  it("values unbilled hours at the latest rate and expects a full month", () => {
    const { months } = marginBook(input);
    const november = months.find(({ month }) => month === "2026-11");
    const december = months.find(({ month }) => month === "2026-12");

    expect(november).toMatchObject({
      kind: "worked",
      hours: 60,
      earned: 240_000,
      expected: null,
    });
    expect(december).toMatchObject({ kind: "worked", earned: 80_000 });
    expect(december?.expected).toBeCloseTo(248_000);
  });

  it("leaves out days that are on the invoice of the month before", () => {
    const { months } = marginBook({
      ...input,
      rows: [
        ...input.rows,
        // November and the first two days of December
        invoice({ issued: "2026-12-03", cents: 256_000, hours: 64 }),
      ],
    });
    const december = months.find(({ month }) => month === "2026-12");

    expect(december).toMatchObject({ hours: 16, earned: 64_000 });
    expect(december?.expected).toBeCloseTo(232_000);
  });

  it("predicts three months, with the costs that run on", () => {
    const { months } = marginBook(input);

    expect(months.slice(-3)).toMatchObject([
      { month: "2027-01", kind: "forecast", costs: 25_000 },
      { month: "2027-02", kind: "forecast" },
      { month: "2027-03", kind: "forecast" },
    ]);
  });

  it("has no margin without earnings, and names missing rates", () => {
    const { months, unconverted } = marginBook({
      ...input,
      rows: [],
      work: { entries: [], goals: {}, syncedAt: null },
      rates: null,
    });

    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ earned: 0, margin: null, tax: 0 });
    expect(unconverted).toEqual(["EUR"]);
  });
});
