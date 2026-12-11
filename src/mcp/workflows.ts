import dayjs from "dayjs";
import { resolveOutputFile, type McpConfig } from "./config";
import { fetchSavedInvoices, saveInvoice } from "./invoice/api-client";
import {
  buildNextInvoice,
  pickTemplate,
  summarize,
  type InvoiceLineInput,
} from "./invoice/build";
import {
  fileExists,
  renderInvoicePdf,
  renderTimesheetPdf,
  writePdf,
} from "./render";
import {
  buildTimesheet,
  type Timesheet,
  type TimesheetEntryInput,
} from "./timesheet/model";

/**
 * Each workflow is split into "prepare" (validate everything, touch nothing)
 * and "commit" (render, store, write). The combined tool prepares both halves
 * before committing either, so a problem with the invoice cannot leave a
 * timesheet behind on its own.
 */

export interface WriteOptions {
  /** Compute and validate only; store and write nothing */
  dryRun?: boolean;
  /** Allow replacing an existing PDF and adding a version to a saved invoice */
  overwrite?: boolean;
}

export interface TimesheetInput {
  entries: TimesheetEntryInput[];
  month?: string;
  periodStart?: string;
  periodEnd?: string;
}

export interface TimesheetResult {
  month: string;
  periodStart: string;
  periodEnd: string;
  totalHours: number;
  entryCount: number;
  rows: Timesheet["rows"];
  file: string;
  written: boolean;
  warnings: string[];
}

export interface InvoiceInput {
  lines: InvoiceLineInput[];
  issueDate?: string;
  dueDate?: string;
  number?: string;
  /** Copy from this saved invoice instead of the most recent one */
  templateNumber?: string;
}

export interface InvoiceResult {
  number: string;
  issued: string;
  due: string;
  total: number;
  currency: string;
  buyer: string;
  lines: {
    description: string;
    hours: number;
    rate: number;
    amount: number;
    periodStart: string;
    periodEnd: string;
  }[];
  templateNumber: string;
  file: string;
  written: boolean;
  /** Version in the app's saved list; null on a dry run */
  savedVersion: number | null;
  appUrl: string;
  warnings: string[];
}

interface Prepared<T> {
  preview: T;
  commit: () => Promise<T>;
}

async function assertFree(file: string, { dryRun, overwrite }: WriteOptions) {
  if (!dryRun && !overwrite && (await fileExists(file))) {
    throw new Error(
      `${file} already exists. Nothing was written. Call again with overwrite: true to replace it.`,
    );
  }
}

export async function prepareTimesheet(
  config: McpConfig,
  input: TimesheetInput,
  options: WriteOptions,
): Promise<Prepared<TimesheetResult>> {
  const timesheet = buildTimesheet(input);
  const month = dayjs(`${timesheet.month}-01`);

  const file = resolveOutputFile(
    config.timesheet.outputDir,
    config.timesheet.fileName,
    {
      YYYY: month.format("YYYY"),
      YY: month.format("YY"),
      MM: month.format("MM"),
      MMM: month.format("MMM"),
      MMMM: month.format("MMMM"),
    },
  );

  await assertFree(file, options);

  const preview: TimesheetResult = {
    month: timesheet.month,
    periodStart: timesheet.periodStart,
    periodEnd: timesheet.periodEnd,
    totalHours: timesheet.totalHours,
    entryCount: timesheet.rows.length,
    rows: timesheet.rows,
    file,
    written: false,
    warnings: timesheet.warnings,
  };

  return {
    preview,
    commit: async () => {
      await writePdf(
        file,
        await renderTimesheetPdf(timesheet, config.timesheet),
      );

      return { ...preview, written: true };
    },
  };
}

export async function prepareInvoice(
  config: McpConfig,
  input: InvoiceInput,
  options: WriteOptions,
): Promise<Prepared<InvoiceResult>> {
  const saved = await fetchSavedInvoices(config);

  const template = pickTemplate(saved, {
    buyerContains: config.invoice.buyerContains,
    number: input.templateNumber,
  });

  const templateData = template.versions[template.versions.length - 1].data;

  const { invoice, warnings } = buildNextInvoice(templateData, {
    lines: input.lines,
    issueDate: input.issueDate ?? dayjs().format("YYYY-MM-DD"),
    dueDate: input.dueDate,
    number: input.number,
    numberFormat: config.invoice.numberFormat,
  });

  const number = invoice.invoiceNumberObject?.value ?? "";
  const existing = saved.map(summarize).find((item) => item.number === number);

  if (existing && !options.overwrite) {
    const message = `Invoice ${number} is already saved (v${existing.version}, issued ${existing.issued}, ${existing.total} ${existing.currency}).`;

    if (!options.dryRun) {
      throw new Error(
        `${message} Nothing was stored. Pass a different number, or overwrite: true to save this as a new version of it.`,
      );
    }

    warnings.push(
      `${message} Saving needs a different number or overwrite: true.`,
    );
  }

  const issued = dayjs(invoice.dateOfIssue);

  const file = resolveOutputFile(
    config.invoice.outputDir,
    config.invoice.fileName,
    {
      LANG: invoice.language.toUpperCase(),
      NUMBER: number,
      YYYY: issued.format("YYYY"),
      MM: issued.format("MM"),
    },
  );

  await assertFree(file, options);

  const preview: InvoiceResult = {
    number,
    issued: invoice.dateOfIssue,
    due: invoice.paymentDue,
    total: invoice.total,
    currency: invoice.currency,
    buyer: invoice.buyer.name,
    lines: invoice.items.map((item) => ({
      description: item.name,
      hours: item.amount,
      rate: item.netPrice,
      amount: item.preTaxAmount,
      periodStart: item.servicePeriodStart,
      periodEnd: item.servicePeriodEnd,
    })),
    templateNumber: templateData.invoiceNumberObject?.value ?? "",
    file,
    written: false,
    savedVersion: null,
    appUrl: `${config.appUrl}/invoices`,
    warnings,
  };

  return {
    preview,
    commit: async () => {
      // Rendered before anything is stored: a render failure then leaves
      // neither a saved invoice nor a file behind.
      const pdf = await renderInvoicePdf(invoice);
      const { version } = await saveInvoice(config, invoice);

      await writePdf(file, pdf);

      return { ...preview, written: true, savedVersion: version };
    },
  };
}

export async function listInvoices(config: McpConfig) {
  const saved = await fetchSavedInvoices(config);

  const invoices = saved
    .map(summarize)
    .sort((a, b) => b.issued.localeCompare(a.issued));

  const template = saved.length
    ? summarize(
        pickTemplate(saved, { buyerContains: config.invoice.buyerContains }),
      )
    : null;

  return { invoices, templateNumber: template?.number ?? null };
}
