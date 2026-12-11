import {
  invoiceSchema,
  type InvoiceData,
  type InvoiceItemData,
} from "@/app/schema";
import { type SavedInvoice } from "@/app/schema/saved-invoice";
import dayjs from "dayjs";
import { isIsoDate } from "../timesheet/model";

/**
 * Pure invoice logic: picks the previous invoice to copy from and derives the
 * next one from it. Seller, buyer, rate, notes, language, currency and layout
 * all carry over; only number, dates, hours and period change.
 */

export interface InvoiceLineInput {
  hours: number;
  periodStart: string;
  periodEnd: string;
  /** Defaults to the description of the template's first line */
  description?: string;
  /** Defaults to the rate of the template's first line */
  rate?: number;
}

export interface InvoiceRequest {
  lines: InvoiceLineInput[];
  /** YYYY-MM-DD */
  issueDate: string;
  /** Defaults to the same payment term as the template */
  dueDate?: string;
  /** Defaults to `numberFormat` filled from the issue date */
  number?: string;
  numberFormat: string;
}

export interface InvoiceSummary {
  id: string;
  number: string;
  buyer: string;
  issued: string;
  due: string;
  total: number;
  currency: string;
  version: number;
  updatedAt: string;
  lines: {
    description: string;
    quantity: number;
    unit: string;
    rate: number;
  }[];
}

const round2 = (value: number) => Number(value.toFixed(2));

const latestData = (invoice: SavedInvoice) =>
  invoice.versions[invoice.versions.length - 1].data;

export function summarize(invoice: SavedInvoice): InvoiceSummary {
  const data = latestData(invoice);

  return {
    id: invoice.id,
    number: data.invoiceNumberObject?.value ?? "",
    buyer: data.buyer.name,
    issued: data.dateOfIssue,
    due: data.paymentDue,
    total: data.total,
    currency: data.currency,
    version: invoice.versions[invoice.versions.length - 1].version,
    updatedAt: invoice.updatedAt,
    lines: data.items.map((item) => ({
      description: item.name,
      quantity: item.amount,
      unit: item.unit ?? "",
      rate: item.netPrice,
    })),
  };
}

/**
 * The template is the most recently issued invoice, optionally narrowed to one
 * buyer or pinned to a specific invoice number.
 */
export function pickTemplate(
  invoices: SavedInvoice[],
  { buyerContains, number }: { buyerContains?: string; number?: string } = {},
): SavedInvoice {
  if (number) {
    const match = invoices.find(
      (invoice) => latestData(invoice).invoiceNumberObject?.value === number,
    );

    if (!match) {
      throw new Error(`No saved invoice has the number ${number}.`);
    }

    return match;
  }

  const needle = buyerContains?.toLowerCase();

  const candidates = invoices
    .filter(
      (invoice) =>
        !needle ||
        latestData(invoice).buyer.name.toLowerCase().includes(needle),
    )
    .sort(
      (a, b) =>
        latestData(b).dateOfIssue.localeCompare(latestData(a).dateOfIssue) ||
        b.updatedAt.localeCompare(a.updatedAt),
    );

  if (candidates.length === 0) {
    throw new Error(
      needle
        ? `No saved invoice for a buyer containing "${buyerContains}" to use as template.`
        : "No saved invoice to use as template. Create the first one in the app.",
    );
  }

  return candidates[0];
}

export function invoiceNumberFor(format: string, issueDate: string) {
  const date = dayjs(issueDate);

  return format
    .replaceAll("{YYYY}", date.format("YYYY"))
    .replaceAll("{MM}", date.format("MM"));
}

/** Same arithmetic as the invoice form, so the app shows identical totals */
function withTotals(item: InvoiceItemData): InvoiceItemData {
  const netAmount = round2(Number(item.amount) * Number(item.netPrice));
  const isNumericVat = item.vat !== "NP" && item.vat !== "OO";
  const vatAmount = isNumericVat
    ? round2((netAmount * Number(item.vat)) / 100)
    : 0;

  return {
    ...item,
    netAmount,
    vatAmount,
    preTaxAmount: round2(netAmount + vatAmount),
  };
}

export function buildNextInvoice(
  template: InvoiceData,
  request: InvoiceRequest,
): { invoice: InvoiceData; warnings: string[] } {
  const warnings: string[] = [];

  if (request.lines.length === 0) {
    throw new Error("An invoice needs at least one line.");
  }

  for (const [name, value] of [
    ["issueDate", request.issueDate],
    ["dueDate", request.dueDate],
    ...request.lines.flatMap(
      (line) =>
        [
          ["periodStart", line.periodStart],
          ["periodEnd", line.periodEnd],
        ] as const,
    ),
  ] as const) {
    if (value !== undefined && !isIsoDate(value)) {
      throw new Error(`${name} "${value}" is not a valid YYYY-MM-DD date.`);
    }
  }

  const termDays = dayjs(template.paymentDue).diff(
    dayjs(template.dateOfIssue),
    "day",
  );

  const dueDate =
    request.dueDate ??
    dayjs(request.issueDate)
      .add(termDays > 0 ? termDays : 14, "day")
      .format("YYYY-MM-DD");

  if (dueDate < request.issueDate) {
    throw new Error(`Due date ${dueDate} is before issue date.`);
  }

  const base = template.items[0];

  const items = request.lines.map((line) => {
    if (!(line.hours > 0)) {
      throw new Error("Hours on an invoice line must be positive.");
    }

    if (line.periodStart > line.periodEnd) {
      throw new Error(
        `Period ${line.periodStart} to ${line.periodEnd} is reversed.`,
      );
    }

    return withTotals({
      ...base,
      name: line.description?.trim() || base.name,
      amount: round2(line.hours),
      netPrice: line.rate ?? base.netPrice,
      servicePeriodStart: line.periodStart,
      servicePeriodEnd: line.periodEnd,
    });
  });

  if (template.stripeDueAmountOverride) {
    warnings.push(
      `The template had a hand-written due line ("${template.stripeDueAmountOverride}"). It was dropped so the line is generated from the new total and due date.`,
    );
  }

  const lastPeriodEnd = request.lines
    .map((line) => line.periodEnd)
    .sort()
    .at(-1)!;

  // Re-validated so that what is stored is exactly what the app would accept
  const invoice = invoiceSchema.parse({
    ...template,
    invoiceNumberObject: {
      label: template.invoiceNumberObject?.label ?? "",
      value:
        request.number?.trim() ||
        invoiceNumberFor(request.numberFormat, request.issueDate),
    },
    dateOfIssue: request.issueDate,
    dateOfService: lastPeriodEnd,
    paymentDue: dueDate,
    stripeDueAmountOverride: "",
    items,
    total: round2(items.reduce((sum, item) => sum + item.preTaxAmount, 0)),
  });

  return { invoice, warnings };
}
