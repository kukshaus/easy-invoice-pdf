import { StripeInvoicePdfTemplate } from "@/app/(app)/components/invoice-pdf-stripe-template";
import { InvoicePdfTemplate } from "@/app/(app)/components/invoice-pdf-template";
import { type InvoiceData } from "@/app/schema";
// The MCP server runs in plain Node, where the Node build is the right one.
// scripts/mcp.mjs aliases the browser build used by the templates onto it, so
// both sides share one font registry.
// eslint-disable-next-line no-restricted-imports
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { access, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement, type ReactElement } from "react";
import { type McpConfig } from "./config";
import { type Timesheet } from "./timesheet/model";
import { TimesheetDocument } from "./timesheet/pdf";

// The templates are components that return a <Document>; renderToBuffer is
// typed for the <Document> element itself.
const render = (element: ReactElement) =>
  renderToBuffer(element as ReactElement<DocumentProps>);

/** Renders with the app's own templates, so the PDF matches the app's */
export async function renderInvoicePdf(invoice: InvoiceData) {
  const Template =
    invoice.template === "stripe"
      ? StripeInvoicePdfTemplate
      : InvoicePdfTemplate;

  return render(createElement(Template, { invoiceData: invoice }));
}

export async function renderTimesheetPdf(
  timesheet: Timesheet,
  settings: McpConfig["timesheet"],
) {
  return render(createElement(TimesheetDocument, { timesheet, settings }));
}

export async function fileExists(file: string) {
  try {
    await access(file);

    return true;
  } catch {
    return false;
  }
}

/** Written to a temporary file and renamed, so a crash leaves no half PDF */
export async function writePdf(file: string, content: Buffer) {
  await mkdir(path.dirname(file), { recursive: true });

  const temporary = `${file}.${process.pid}.tmp`;

  await writeFile(temporary, content);
  await rename(temporary, file);
}
