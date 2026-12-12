import type { SavedInvoice } from "@/app/schema/saved-invoice";
import { describe, expect, it } from "vitest";
import { toLedger, toLedgerRow } from "../invoice-ledger";
import {
  approvalSummary,
  auditTrail,
  fallingDue,
  reconcile,
  reconcileAll,
} from "../invoice-workflow";

const TODAY = "2026-12-11";

function invoice(
  overrides: Partial<
    Pick<
      SavedInvoice,
      | "id"
      | "paymentState"
      | "paidOn"
      | "receivedCents"
      | "differenceReason"
      | "approvedOn"
      | "paymentEvents"
    >
  > & {
    issued?: string;
    due?: string;
    total?: number;
    items?: { amount: number; netPrice: number; preTaxAmount?: number }[];
  } = {},
): SavedInvoice {
  const {
    id = "a",
    issued = "2026-12-01",
    due = "2026-12-20",
    total = 1000,
    items = [{ amount: 10, netPrice: 100, preTaxAmount: 1000 }],
    ...record
  } = overrides;

  return {
    id,
    createdAt: `${issued}T08:00:00.000Z`,
    updatedAt: `${issued}T08:00:00.000Z`,
    ...record,
    versions: [
      {
        version: 1,
        savedAt: `${issued}T08:00:00.000Z`,
        data: {
          invoiceNumberObject: { label: "Invoice number", value: `N-${id}` },
          buyer: { name: "Acme Ltd." },
          dateOfIssue: issued,
          paymentDue: due,
          total,
          currency: "USD",
          language: "en",
          items: items.map((item) => ({ unit: "hours", vat: 0, ...item })),
        },
      },
    ],
  } as unknown as SavedInvoice;
}

describe("fallingDue", () => {
  it("starts the curve at what is already overdue and adds each due date", () => {
    const rows = toLedger(
      [
        invoice({ id: "late", due: "2026-12-01", total: 300 }),
        invoice({ id: "soon", due: "2026-12-15", total: 200 }),
        invoice({
          id: "next",
          due: "2026-12-30",
          total: 500,
          approvedOn: "2026-12-05",
        }),
        invoice({ id: "far", due: "2027-02-01", total: 1000 }),
        invoice({ id: "paid", paymentState: "paid", paidOn: "2026-12-02" }),
        invoice({ id: "draft", paymentState: "draft" }),
      ],
      TODAY,
    );

    const result = fallingDue(rows, TODAY);

    expect(result.buckets.map(({ cents, count }) => [cents, count])).toEqual([
      [30000, 1],
      [20000, 1],
      [50000, 1],
      [100000, 1],
    ]);
    expect(result.points).toEqual([
      { day: "2026-12-11", cents: 30000, approvedCents: 0 },
      { day: "2026-12-15", cents: 50000, approvedCents: 0 },
      { day: "2026-12-30", cents: 100000, approvedCents: 50000 },
      { day: "2027-02-01", cents: 200000, approvedCents: 50000 },
    ]);
    expect(result.totalCents).toBe(200000);
    expect(result.to).toBe("2027-02-01");
  });

  it("covers at least 30 days when nothing is owed", () => {
    const result = fallingDue([], TODAY);

    expect(result.totalCents).toBe(0);
    expect(result.points).toEqual([
      { day: "2026-12-11", cents: 0, approvedCents: 0 },
      { day: "2027-01-10", cents: 0, approvedCents: 0 },
    ]);
  });
});

describe("approvalSummary", () => {
  it("splits unpaid invoices into waiting and approved", () => {
    const rows = toLedger(
      [
        invoice({ id: "old", issued: "2026-11-20", total: 100 }),
        invoice({ id: "new", issued: "2026-12-08", total: 200 }),
        invoice({
          id: "ok",
          issued: "2026-12-01",
          approvedOn: "2026-12-09",
          total: 400,
        }),
        invoice({
          id: "paid",
          issued: "2026-11-01",
          approvedOn: "2026-11-03",
          paymentState: "paid",
          paidOn: "2026-11-20",
        }),
        invoice({ id: "draft", paymentState: "draft" }),
      ],
      TODAY,
    );

    const result = approvalSummary(rows, TODAY);

    expect(result.waiting.map(({ id }) => id)).toEqual(["old", "new"]);
    expect(result.waitingCents).toBe(30000);
    expect(result.oldestDays).toBe(21);
    expect(result.approved.map(({ id }) => id)).toEqual(["ok"]);
    expect(result.approvedCents).toBe(40000);
    expect(result.approvedThisWeekCount).toBe(1);
    expect(result.approvedThisWeekCents).toBe(40000);
    // (8 + 2) / 2
    expect(result.averageDaysToApprove).toBe(5);
  });
});

describe("reconcile", () => {
  const paid = { paymentState: "paid" as const, paidOn: "2026-12-10" };

  function run(source: SavedInvoice, tolerance: 0 | 1 | 2 = 0) {
    return reconcile(toLedgerRow(source, TODAY), source, tolerance);
  }

  it("matches an invoice paid in full and on time", () => {
    const result = run(invoice({ ...paid, receivedCents: 100000 }));

    expect(result.status).toBe("Matched");
    expect(result.checks.map(({ state }) => state)).toEqual(["ok", "ok", "ok"]);
  });

  it("raises an exception when less arrived, unless it is within the tolerance", () => {
    const short = invoice({ ...paid, receivedCents: 98500 });

    expect(run(short).status).toBe("Exception");
    expect(run(short, 1).status).toBe("Exception");
    expect(run(short, 2).status).toBe("Matched");
  });

  it("stops blocking once the difference is accepted with a reason", () => {
    const result = run(
      invoice({ ...paid, receivedCents: 98500, differenceReason: "bank-fee" }),
    );

    expect(result.status).toBe("Accepted");
    expect(result.exceptionCount).toBe(0);
  });

  it("counts a paid invoice with no amount as paid in full", () => {
    const result = run(invoice(paid));

    expect(result.status).toBe("Matched");
    expect(result.checks[1].state).toBe("info");
  });

  it("flags lines that do not add up to the total", () => {
    const result = run(
      invoice({
        total: 1000,
        items: [{ amount: 9, netPrice: 100, preTaxAmount: 900 }],
      }),
    );

    expect(result.status).toBe("Exception");
    expect(result.linesDifferenceCents).toBe(-10000);
  });

  it("falls back to quantity times price when a line has no gross amount", () => {
    const result = run(
      invoice({ total: 1265.06, items: [{ amount: 29.42, netPrice: 43 }] }),
    );

    expect(result.linesCents).toBe(126506);
    expect(result.checks[0].state).toBe("ok");
  });

  it("reports a late payment without making it an exception", () => {
    const result = run(
      invoice({
        due: "2026-12-05",
        paymentState: "paid",
        paidOn: "2026-12-09",
        receivedCents: 100000,
      }),
    );

    expect(result.daysLate).toBe(4);
    expect(result.status).toBe("Matched");
    expect(result.checks[2].state).toBe("info");
  });

  it("lists exceptions first", () => {
    const sources = [
      invoice({ id: "fine", ...paid, receivedCents: 100000 }),
      invoice({ id: "open" }),
      invoice({ id: "short", ...paid, receivedCents: 50000 }),
    ];
    const all = reconcileAll(
      toLedger(sources, TODAY),
      new Map(sources.map((source) => [source.id, source])),
      0,
    );

    expect(all.map(({ row }) => row.id)).toEqual(["short", "open", "fine"]);
  });
});

describe("auditTrail", () => {
  it("lists saves and record changes, newest first", () => {
    const entries = auditTrail([
      invoice({
        paymentEvents: [
          {
            at: "2026-12-02T09:00:00.000Z",
            state: "open",
            action: "approved",
            detail: "2026-12-02",
          },
          { at: "2026-12-10T09:00:00.000Z", state: "paid" },
          {
            at: "2026-12-10T10:00:00.000Z",
            state: "paid",
            action: "difference-accepted",
            detail: "bank-fee",
          },
        ],
      }),
    ]);

    expect(entries.map(({ title }) => title)).toEqual([
      "Payment difference accepted",
      "Marked as paid",
      "Approved by the client",
      "Invoice saved",
    ]);
    expect(entries[0].detail).toBe("Reason: bank fee");
    expect(entries[1].kind).toBe("Payment");
  });
});
