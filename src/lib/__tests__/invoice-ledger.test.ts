import type { SavedInvoice } from "@/app/schema/saved-invoice";
import { describe, expect, it } from "vitest";
import {
  byClient,
  daysBetween,
  mainCurrency,
  monthlyInvoiced,
  queryLedger,
  summarize,
  toLedger,
  toLedgerRow,
} from "../invoice-ledger";

const TODAY = "2026-12-11";

function invoice(
  overrides: {
    id?: string;
    number?: string;
    buyer?: string;
    issued?: string;
    due?: string;
    total?: number;
    currency?: string;
    hours?: number;
    paymentState?: SavedInvoice["paymentState"];
    paidOn?: string;
  } = {},
): SavedInvoice {
  const {
    id = "a",
    number = "1/12-2026",
    buyer = "Acme Ltd.",
    issued = "2026-12-03",
    due = "2026-12-10",
    total = 1265.06,
    currency = "USD",
    hours = 29.42,
    paymentState,
    paidOn,
  } = overrides;

  return {
    id,
    createdAt: `${issued}T08:00:00.000Z`,
    updatedAt: `${issued}T08:00:00.000Z`,
    paymentState,
    paidOn,
    versions: [
      {
        version: 1,
        savedAt: `${issued}T08:00:00.000Z`,
        data: {
          invoiceNumberObject: { label: "Invoice number", value: number },
          buyer: { name: buyer },
          dateOfIssue: issued,
          paymentDue: due,
          total,
          currency,
          language: "en",
          items: [{ amount: hours, unit: "hours", netPrice: 43 }],
        },
      },
    ],
  } as unknown as SavedInvoice;
}

describe("daysBetween", () => {
  it("counts whole days across a month end", () => {
    expect(daysBetween("2026-11-28", "2026-12-02")).toBe(4);
    expect(daysBetween("2026-12-02", "2026-11-28")).toBe(-4);
  });

  it("returns 0 for anything that is not a YYYY-MM-DD day", () => {
    expect(daysBetween("", "2026-12-02")).toBe(0);
    expect(daysBetween("03.12.2026", "2026-12-02")).toBe(0);
  });
});

describe("toLedgerRow", () => {
  it("reads an invoice without a payment state as open, and overdue once the due date has passed", () => {
    const row = toLedgerRow(invoice({ due: "2026-12-10" }), TODAY);

    expect(row.status).toBe("Overdue");
    expect(row.daysOverdue).toBe(1);
    expect(row.cents).toBe(126506);
    expect(row.hours).toBe(29.42);
  });

  it("is still open on the due date itself", () => {
    const row = toLedgerRow(invoice({ due: TODAY }), TODAY);

    expect(row.status).toBe("Open");
    expect(row.daysLeft).toBe(0);
    expect(row.daysOverdue).toBe(0);
  });

  it("never calls a paid or draft invoice overdue", () => {
    const paid = toLedgerRow(
      invoice({ paymentState: "paid", paidOn: "2026-12-09" }),
      TODAY,
    );
    const draft = toLedgerRow(invoice({ paymentState: "draft" }), TODAY);

    expect(paid.status).toBe("Paid");
    expect(paid.daysToPay).toBe(6);
    expect(paid.daysOverdue).toBe(0);
    expect(draft.status).toBe("Draft");
    expect(draft.daysOverdue).toBe(0);
  });

  it("ignores a leftover paid date once the invoice is reopened", () => {
    const row = toLedgerRow(
      invoice({ paymentState: "open", paidOn: "2026-12-09" }),
      TODAY,
    );

    expect(row.paidOn).toBeNull();
    expect(row.daysToPay).toBeNull();
  });

  it("does not count items in other units as hours", () => {
    const fixed = invoice();

    fixed.versions[0].data.items[0].unit = "pcs";

    expect(toLedgerRow(fixed, TODAY).hours).toBe(0);
  });
});

describe("summarize", () => {
  const rows = toLedger(
    [
      invoice({ id: "overdue", due: "2026-12-01", total: 100.1 }),
      invoice({ id: "soon", due: "2026-12-15", total: 200.2 }),
      invoice({ id: "later", due: "2027-01-20", total: 50 }),
      invoice({
        id: "paid",
        issued: "2026-10-02",
        paymentState: "paid",
        paidOn: "2026-10-12",
        total: 1000,
        hours: 10,
      }),
      invoice({
        id: "paid-last-year",
        issued: "2025-12-20",
        paymentState: "paid",
        paidOn: "2026-01-05",
        total: 400,
      }),
      invoice({ id: "draft", paymentState: "draft", total: 999 }),
    ],
    TODAY,
  );

  const summary = summarize(rows, TODAY);

  it("counts each status once", () => {
    expect(summary.counts).toEqual({ Draft: 1, Open: 2, Overdue: 1, Paid: 2 });
  });

  it("adds open and overdue into outstanding, without float drift", () => {
    expect(summary.outstandingCents).toBe(10010 + 20020 + 5000);
    expect(summary.overdueCents).toBe(10010);
  });

  it("treats only open invoices due within 7 days as due soon", () => {
    expect(summary.dueSoonCount).toBe(1);
    expect(summary.dueSoonCents).toBe(20020);
  });

  it("books a payment in the year the money arrived", () => {
    expect(summary.paidThisYearCents).toBe(100000 + 40000);
  });

  it("leaves drafts and other years out of invoiced this year", () => {
    expect(summary.invoicedThisYearCents).toBe(10010 + 20020 + 5000 + 100000);
    expect(summary.hoursThisYear).toBeCloseTo(29.42 * 3 + 10);
  });

  it("averages days to pay over paid invoices", () => {
    expect(summary.averageDaysToPay).toBe(13);
  });

  it("reports no average when nothing is paid", () => {
    expect(
      summarize(toLedger([invoice()], TODAY), TODAY).averageDaysToPay,
    ).toBeNull();
  });
});

describe("monthlyInvoiced", () => {
  it("returns consecutive months ending with the current one, across a year end", () => {
    const months = monthlyInvoiced([], "2027-02-03", 4).map(
      ({ month }) => month,
    );

    expect(months).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });

  it("splits a month into paid and unpaid and skips drafts", () => {
    const rows = toLedger(
      [
        invoice({ id: "p", issued: "2026-11-05", paymentState: "paid" }),
        invoice({ id: "o", issued: "2026-11-20", total: 10 }),
        invoice({ id: "d", issued: "2026-11-21", paymentState: "draft" }),
      ],
      TODAY,
    );

    const november = monthlyInvoiced(rows, TODAY).find(
      ({ month }) => month === "2026-11",
    );

    expect(november).toEqual({
      month: "2026-11",
      paidCents: 126506,
      unpaidCents: 1000,
      ids: ["p", "o"],
    });
  });
});

describe("byClient and mainCurrency", () => {
  const rows = toLedger(
    [
      invoice({ id: "1", buyer: "Small", total: 10 }),
      invoice({ id: "2", buyer: "Big", total: 500 }),
      invoice({ id: "3", buyer: "Big", total: 500 }),
      invoice({ id: "4", buyer: "Big", total: 9, currency: "EUR" }),
      invoice({ id: "5", buyer: "Draft only", paymentState: "draft" }),
    ],
    TODAY,
  );

  it("ranks clients by invoiced amount and leaves drafts out", () => {
    const usd = rows.filter(({ currency }) => currency === "USD");

    expect(byClient(usd)).toEqual([
      { buyer: "Big", cents: 100000, count: 2 },
      { buyer: "Small", cents: 1000, count: 1 },
    ]);
  });

  it("picks the currency most invoices use", () => {
    expect(mainCurrency(rows)).toBe("USD");
    expect(mainCurrency([])).toBeNull();
  });
});

describe("queryLedger", () => {
  const rows = toLedger(
    [
      invoice({ id: "paid", number: "1/10-2026", paymentState: "paid" }),
      invoice({ id: "open", number: "1/01-2027", due: "2026-12-20" }),
      invoice({ id: "late", number: "1/11-2026", due: "2026-11-12" }),
      invoice({ id: "later", number: "1/12-2026", due: "2026-12-10" }),
    ],
    TODAY,
  );

  const all = { status: null, text: "", sort: "due", ids: null } as const;

  it("puts the longest overdue first and paid last by default", () => {
    expect(queryLedger(rows, all).map(({ id }) => id)).toEqual([
      "late",
      "later",
      "open",
      "paid",
    ]);
  });

  it("filters by status, text and a set of ids together", () => {
    expect(
      queryLedger(rows, { ...all, status: "Overdue", text: "1/11" }).map(
        ({ id }) => id,
      ),
    ).toEqual(["late"]);

    expect(
      queryLedger(rows, { ...all, ids: ["open", "paid"], text: "acme" }).map(
        ({ id }) => id,
      ),
    ).toEqual(["open", "paid"]);
  });

  it("finds an invoice by its amount", () => {
    expect(queryLedger(rows, { ...all, text: "1265.06" })).toHaveLength(4);
    expect(queryLedger(rows, { ...all, text: "999" })).toHaveLength(0);
  });
});
