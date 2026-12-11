import { invoiceSchema, type InvoiceData } from "@/app/schema";
import { type SavedInvoice } from "@/app/schema/saved-invoice";
import { describe, expect, it } from "vitest";
import {
  buildNextInvoice,
  invoiceNumberFor,
  pickTemplate,
} from "../invoice/build";
import { resolveOutputFile } from "../config";

const template: InvoiceData = invoiceSchema.parse({
  language: "en",
  dateFormat: "MMMM D, YYYY",
  currency: "USD",
  template: "stripe",
  invoiceNumberObject: { label: "Invoice number", value: "1/12-2026" },
  dateOfIssue: "2026-12-03",
  dateOfService: "2026-10-31",
  paymentDue: "2026-12-10",
  seller: { name: "Seller", address: "Street 1", email: "seller@example.com" },
  buyer: { name: "Acme Pte. Ltd.", address: "Road 2", email: "b@example.com" },
  items: [
    {
      name: "Consulting",
      servicePeriodStart: "2026-10-01",
      servicePeriodEnd: "2026-10-31",
      amount: 29.42,
      unit: "hours",
      netPrice: 43,
      vat: "NP",
      netAmount: 1265.06,
      vatAmount: 0,
      preTaxAmount: 1265.06,
    },
  ],
  total: 1265.06,
  notes: "No VAT charged.",
});

const saved = (data: InvoiceData, updatedAt = "2026-01-01"): SavedInvoice => ({
  id: data.invoiceNumberObject?.value ?? "x",
  createdAt: updatedAt,
  updatedAt,
  versions: [{ version: 1, savedAt: updatedAt, data }],
});

const line = {
  hours: 59.57,
  periodStart: "2026-12-01",
  periodEnd: "2026-12-31",
};

describe("buildNextInvoice", () => {
  it("carries the template over and changes number, dates, hours and period", () => {
    const { invoice, warnings } = buildNextInvoice(template, {
      lines: [line],
      issueDate: "2027-01-04",
      numberFormat: "1/{MM}-{YYYY}",
    });

    expect(invoice.invoiceNumberObject?.value).toBe("1/01-2027");
    expect(invoice.dateOfIssue).toBe("2027-01-04");
    // Same 7-day term as the template
    expect(invoice.paymentDue).toBe("2027-01-11");
    expect(invoice.dateOfService).toBe("2026-12-31");
    expect(invoice.items).toHaveLength(1);
    expect(invoice.items[0]).toMatchObject({
      name: "Consulting",
      amount: 59.57,
      netPrice: 43,
      netAmount: 2561.51,
      preTaxAmount: 2561.51,
      servicePeriodStart: "2026-12-01",
      servicePeriodEnd: "2026-12-31",
    });
    expect(invoice.total).toBe(2561.51);
    expect(invoice.seller).toEqual(template.seller);
    expect(invoice.buyer).toEqual(template.buyer);
    expect(invoice.notes).toBe(template.notes);
    expect(warnings).toEqual([]);
  });

  it("supports several lines with their own text and rate, and VAT", () => {
    const withVat = {
      ...template,
      items: [{ ...template.items[0], vat: 19 }],
    };

    const { invoice } = buildNextInvoice(withVat, {
      lines: [
        { ...line, hours: 10 },
        { ...line, hours: 2, description: "Audit", rate: 50 },
      ],
      issueDate: "2027-01-04",
      dueDate: "2027-02-01",
      number: "7/2027",
      numberFormat: "unused",
    });

    expect(invoice.invoiceNumberObject?.value).toBe("7/2027");
    expect(invoice.paymentDue).toBe("2027-02-01");
    expect(invoice.items.map((item) => item.preTaxAmount)).toEqual([
      511.7, 119,
    ]);
    expect(invoice.items[1].name).toBe("Audit");
    expect(invoice.total).toBe(630.7);
  });

  it("drops a hand-written due line, which would show the old amount", () => {
    const { invoice, warnings } = buildNextInvoice(
      { ...template, stripeDueAmountOverride: "$1 due yesterday" },
      { lines: [line], issueDate: "2027-01-04", numberFormat: "1/{MM}-{YYYY}" },
    );

    expect(invoice.stripeDueAmountOverride).toBe("");
    expect(warnings).toHaveLength(1);
  });

  it("rejects impossible input", () => {
    const base = { issueDate: "2027-01-04", numberFormat: "x" };

    expect(() => buildNextInvoice(template, { ...base, lines: [] })).toThrow();
    expect(() =>
      buildNextInvoice(template, { ...base, lines: [{ ...line, hours: 0 }] }),
    ).toThrow(/positive/);
    expect(() =>
      buildNextInvoice(template, {
        ...base,
        lines: [{ ...line, periodEnd: "2026-11-30" }],
      }),
    ).toThrow(/reversed/);
    expect(() =>
      buildNextInvoice(template, {
        ...base,
        lines: [line],
        dueDate: "2027-01-01",
      }),
    ).toThrow(/before issue date/);
  });
});

describe("pickTemplate", () => {
  const older = saved({
    ...template,
    invoiceNumberObject: { label: "", value: "1/11-2026" },
    dateOfIssue: "2026-11-05",
  });
  const other = saved({
    ...template,
    invoiceNumberObject: { label: "", value: "9/12-2026" },
    dateOfIssue: "2026-12-20",
    buyer: { ...template.buyer, name: "Other GmbH" },
  });

  it("takes the most recently issued invoice, optionally for one buyer", () => {
    const all = [older, saved(template), other];

    expect(pickTemplate(all).id).toBe("9/12-2026");
    expect(pickTemplate(all, { buyerContains: "acme" }).id).toBe("1/12-2026");
    expect(pickTemplate(all, { number: "1/11-2026" }).id).toBe("1/11-2026");
  });

  it("says so when nothing fits", () => {
    expect(() => pickTemplate([])).toThrow(/No saved invoice/);
    expect(() => pickTemplate([older], { number: "nope" })).toThrow(/nope/);
  });
});

describe("file names", () => {
  it("fills the number pattern from the issue date", () => {
    expect(invoiceNumberFor("1/{MM}-{YYYY}", "2027-01-04")).toBe("1/01-2027");
  });

  it("never lets a value become a path", () => {
    expect(
      resolveOutputFile("/out", "invoice-{LANG}-{NUMBER}.pdf", {
        LANG: "EN",
        NUMBER: "1/12-2026",
      }),
    ).toBe("/out/invoice-EN-1-12-2026.pdf");

    expect(
      resolveOutputFile("/out", "{NUMBER}.pdf", { NUMBER: "../../etc/x" }),
    ).toBe("/out/..-..-etc-x.pdf");

    expect(() => resolveOutputFile("/out", "../x.pdf", {})).toThrow(/leave/);
  });
});
