import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { entriesWindow, entryHours } from "@/lib/work-hours";
import { loadConfig } from "./config";
import { syncHours } from "./invoice/api-client";
import {
  listInvoices,
  prepareInvoice,
  prepareTimesheet,
  type InvoiceResult,
  type TimesheetResult,
} from "./workflows";

const INSTRUCTIONS = `Monthly billing for a contractor: a timesheet PDF and the invoice that goes with it.

When the user shares screenshots or a list of worked times and asks for a timesheet, an invoice, or both:
1. Read every row from the screenshots yourself: date, start, end, and what was done. Never invent, merge or drop rows. If a value cannot be read, ask about that row instead of guessing.
2. Call create_timesheet_and_invoice (or create_timesheet / create_invoice for one half). Pass "month" as YYYY-MM when the user names one.
3. Afterwards show a compact table of the rows as stored (date, start, end, hours), the total hours, the invoice number, total and due date, both file paths, and every warning, so the user can check it against the screenshot.

The invoice copies seller, buyer, rate, notes and layout from the most recent saved invoice; only number, dates, hours and period change. It is stored in the invoice app's saved list and written as a PDF.
Existing files and existing invoice numbers are never replaced unless overwrite is true: ask the user before setting it. Use dryRun: true to preview without storing anything.
Dates are YYYY-MM-DD, times HH:MM in 24h. Hours come from start and end; pass "hours" on a row only when the source shows a different figure (e.g. a break).

The app's Timesheets page shows worked hours against a weekly goal. Its entries come from the user's working-hours Google Sheet: after adding or changing rows there, call sync_hours with every row of that month's tab.`;

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .describe("YYYY-MM-DD");

const entrySchema = z.object({
  date,
  start: z.string().describe("Start time, HH:MM 24h"),
  end: z.string().describe("Finish time, HH:MM 24h"),
  description: z
    .string()
    .max(1500)
    .describe("What was done, as it should print on the timesheet"),
  hours: z
    .number()
    .positive()
    .optional()
    .describe("Only when it must differ from end minus start"),
});

const timesheetInput = {
  entries: z.array(entrySchema).min(1).max(400),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .describe("YYYY-MM the sheet is for. Default: the month with most hours"),
  periodStart: date
    .optional()
    .describe("Default: the 1st of the month, or an earlier first entry"),
  periodEnd: date
    .optional()
    .describe("Default: the last day of the month, or a later last entry"),
};

const writeOptions = {
  dryRun: z
    .boolean()
    .optional()
    .describe("Validate and compute only; store and write nothing"),
  overwrite: z
    .boolean()
    .optional()
    .describe(
      "Replace an existing PDF / add a version to an existing invoice number. Ask the user first",
    ),
};

const invoiceOptions = {
  issueDate: date.optional().describe("Default: today"),
  dueDate: date
    .optional()
    .describe("Default: same payment term as the previous invoice"),
  invoiceNumber: z
    .string()
    .max(100)
    .optional()
    .describe(
      "Default: the configured pattern, e.g. 1/MM-YYYY of the issue date",
    ),
  templateNumber: z
    .string()
    .optional()
    .describe("Copy from this saved invoice instead of the most recent one"),
};

const timesheetOutput = z.object({
  month: z.string(),
  periodStart: z.string(),
  periodEnd: z.string(),
  totalHours: z.number(),
  entryCount: z.number(),
  rows: z.array(
    z.object({
      date: z.string(),
      start: z.string(),
      end: z.string(),
      hours: z.number(),
      description: z.string(),
    }),
  ),
  file: z.string(),
  written: z.boolean(),
  warnings: z.array(z.string()),
});

const invoiceOutput = z.object({
  number: z.string(),
  issued: z.string(),
  due: z.string(),
  total: z.number(),
  currency: z.string(),
  buyer: z.string(),
  lines: z.array(
    z.object({
      description: z.string(),
      hours: z.number(),
      rate: z.number(),
      amount: z.number(),
      periodStart: z.string(),
      periodEnd: z.string(),
    }),
  ),
  templateNumber: z.string(),
  file: z.string(),
  written: z.boolean(),
  savedVersion: z.number().nullable(),
  appUrl: z.string(),
  warnings: z.array(z.string()),
});

function describeTimesheet(result: TimesheetResult) {
  return [
    `Timesheet ${result.month}: ${result.entryCount} entries, ${result.totalHours} h, period ${result.periodStart} to ${result.periodEnd}.`,
    result.written
      ? `Written: ${result.file}`
      : `Dry run. Would write: ${result.file}`,
    ...result.warnings.map((warning) => `Warning: ${warning}`),
  ].join("\n");
}

function describeInvoice(result: InvoiceResult) {
  return [
    `Invoice ${result.number} to ${result.buyer}: ${result.total.toFixed(2)} ${result.currency}, issued ${result.issued}, due ${result.due} (copied from ${result.templateNumber}).`,
    ...result.lines.map(
      (line) =>
        `- ${line.description}: ${line.hours} h x ${line.rate} = ${line.amount.toFixed(2)} (${line.periodStart} to ${line.periodEnd})`,
    ),
    result.written
      ? `Saved as v${result.savedVersion} at ${result.appUrl}. Written: ${result.file}`
      : `Dry run. Would save to ${result.appUrl} and write: ${result.file}`,
    ...result.warnings.map((warning) => `Warning: ${warning}`),
  ].join("\n");
}

function ok<T extends object>(text: string, structuredContent: T) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: structuredContent as T & Record<string, unknown>,
  };
}

/** Failures come back as tool errors the model can read and act on */
async function guarded<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

export function createServer() {
  const server = new McpServer(
    { name: "easy-invoice", title: "Easy Invoice", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "list_invoices",
    {
      title: "List saved invoices",
      description:
        "Saved invoices from the invoice app, newest first, with their lines, and which one new invoices are copied from.",
      inputSchema: {},
      outputSchema: {
        templateNumber: z.string().nullable(),
        invoices: z.array(
          z.object({
            id: z.string(),
            number: z.string(),
            buyer: z.string(),
            issued: z.string(),
            due: z.string(),
            total: z.number(),
            currency: z.string(),
            version: z.number(),
            updatedAt: z.string(),
            lines: z.array(
              z.object({
                description: z.string(),
                quantity: z.number(),
                unit: z.string(),
                rate: z.number(),
              }),
            ),
          }),
        ),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    () =>
      guarded(async () => {
        const result = await listInvoices(await loadConfig());

        const text = result.invoices.length
          ? result.invoices
              .map(
                (invoice) =>
                  `${invoice.number}  ${invoice.buyer}  issued ${invoice.issued}  due ${invoice.due}  ${invoice.total.toFixed(2)} ${invoice.currency}  v${invoice.version}`,
              )
              .join("\n") +
            `\nTemplate for the next invoice: ${result.templateNumber}`
          : "No saved invoices.";

        return ok(text, result);
      }),
  );

  server.registerTool(
    "create_timesheet",
    {
      title: "Create timesheet PDF",
      description:
        "Builds the monthly timesheet PDF from worked-time rows and writes it to the timesheets folder. Returns the total hours and warnings (overlaps, duplicates, rows outside the period).",
      inputSchema: { ...timesheetInput, ...writeOptions },
      outputSchema: timesheetOutput.shape,
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ dryRun, overwrite, ...input }) =>
      guarded(async () => {
        const options = { dryRun, overwrite };
        const config = await loadConfig();
        const prepared = await prepareTimesheet(config, input, options);
        const result = dryRun ? prepared.preview : await prepared.commit();

        return ok(describeTimesheet(result), result);
      }),
  );

  server.registerTool(
    "create_invoice",
    {
      title: "Create invoice",
      description:
        "Creates the next invoice by copying the most recent saved one and changing number, dates, hours and period. Stores it in the invoice app and writes the PDF to the invoices folder. Use this when the hours are already known; use create_timesheet_and_invoice to do both from worked-time rows.",
      inputSchema: {
        lines: z
          .array(
            z.object({
              hours: z.number().positive(),
              periodStart: date,
              periodEnd: date,
              description: z
                .string()
                .max(500)
                .optional()
                .describe("Default: the previous invoice's description"),
              rate: z
                .number()
                .nonnegative()
                .optional()
                .describe("Default: the previous invoice's rate"),
            }),
          )
          .min(1)
          .max(20)
          .describe("Usually one line: the month's hours and period"),
        ...invoiceOptions,
        ...writeOptions,
      },
      outputSchema: invoiceOutput.shape,
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({ dryRun, overwrite, invoiceNumber, ...input }) =>
      guarded(async () => {
        const options = { dryRun, overwrite };
        const config = await loadConfig();
        const prepared = await prepareInvoice(
          config,
          { ...input, number: invoiceNumber },
          options,
        );
        const result = dryRun ? prepared.preview : await prepared.commit();

        return ok(describeInvoice(result), result);
      }),
  );

  server.registerTool(
    "create_timesheet_and_invoice",
    {
      title: "Create timesheet and invoice",
      description:
        "One step for monthly billing: builds the timesheet PDF from worked-time rows, then the invoice for exactly those hours and that period. Both are validated before either is stored, so a problem leaves nothing half done.",
      inputSchema: {
        ...timesheetInput,
        invoiceDescription: z
          .string()
          .max(500)
          .optional()
          .describe("Invoice line text. Default: the previous invoice's"),
        ...invoiceOptions,
        ...writeOptions,
      },
      outputSchema: { timesheet: timesheetOutput, invoice: invoiceOutput },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({
      dryRun,
      overwrite,
      invoiceDescription,
      invoiceNumber,
      issueDate,
      dueDate,
      templateNumber,
      ...timesheetArgs
    }) =>
      guarded(async () => {
        const options = { dryRun, overwrite };
        const config = await loadConfig();
        const timesheet = await prepareTimesheet(
          config,
          timesheetArgs,
          options,
        );

        const invoice = await prepareInvoice(
          config,
          {
            lines: [
              {
                hours: timesheet.preview.totalHours,
                periodStart: timesheet.preview.periodStart,
                periodEnd: timesheet.preview.periodEnd,
                description: invoiceDescription,
              },
            ],
            issueDate,
            dueDate,
            number: invoiceNumber,
            templateNumber,
          },
          options,
        );

        const result = dryRun
          ? { timesheet: timesheet.preview, invoice: invoice.preview }
          : {
              timesheet: await timesheet.commit(),
              invoice: await invoice.commit(),
            };

        return ok(
          `${describeTimesheet(result.timesheet)}\n\n${describeInvoice(result.invoice)}`,
          result,
        );
      }),
  );

  server.registerTool(
    "sync_hours",
    {
      title: "Sync worked hours",
      description:
        "Stores worked-time rows from the working-hours sheet in the invoice app, for the weekly goal charts. Everything stored between the first and last date sent is replaced, so always send all rows of that span.",
      inputSchema: { entries: timesheetInput.entries },
      outputSchema: {
        stored: z.number(),
        total: z.number(),
        hours: z.number(),
        from: z.string(),
        to: z.string(),
      },
      annotations: {
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    ({ entries }) =>
      guarded(async () => {
        const rows = entries.map((entry) => {
          const start = entry.start.trim().padStart(5, "0");
          const end = entry.end.trim().padStart(5, "0");

          return {
            date: entry.date,
            start,
            end,
            hours: entryHours(start, end, entry.hours),
            description: entry.description,
          };
        });
        const saved = await syncHours(await loadConfig(), rows);
        const { from, to } = entriesWindow(rows);
        const hours =
          Math.round(rows.reduce((sum, row) => sum + row.hours, 0) * 100) / 100;

        return ok(
          `Stored ${saved.stored} entries, ${hours} h, ${from} to ${to}. ${saved.total} entries in the app.`,
          { ...saved, hours, from, to },
        );
      }),
  );

  server.registerPrompt(
    "monthly_billing",
    {
      title: "Timesheet + invoice for a month",
      description:
        "Turn the attached time screenshots into the month's timesheet and invoice.",
      argsSchema: {
        month: z.string().optional().describe("YYYY-MM, e.g. 2026-12"),
      },
    },
    ({ month }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Create my timesheet and the invoice based on it${month ? ` for ${month}` : ""} from the time screenshots in this conversation. Read every row, call create_timesheet_and_invoice, then show me the stored rows, total hours, invoice number, total, due date, file paths and any warnings.`,
          },
        },
      ],
    }),
  );

  return server;
}

await createServer().connect(new StdioServerTransport());
