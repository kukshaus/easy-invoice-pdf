import type { Metadata } from "next";
import { ReconciliationPageClient } from "./page.client";

export const metadata: Metadata = {
  title: "Reconciliation | EasyInvoicePDF.com",
  // Saved invoices are personal, nothing to index here
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ReconciliationPageClient />;
}
