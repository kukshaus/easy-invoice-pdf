import type { Metadata } from "next";
import { ActivityPageClient } from "./page.client";

export const metadata: Metadata = {
  title: "Audit trail | EasyInvoicePDF.com",
  // Saved invoices are personal, nothing to index here
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ActivityPageClient />;
}
