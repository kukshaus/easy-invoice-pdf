import type { Metadata } from "next";
import { TimesheetsPageClient } from "./page.client";

export const metadata: Metadata = {
  title: "Timesheets | EasyInvoicePDF.com",
  // The log of sent timesheets is personal, nothing to index here
  robots: { index: false, follow: false },
};

export default function Page() {
  return <TimesheetsPageClient />;
}
