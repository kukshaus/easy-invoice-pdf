import type { Metadata } from "next";
import { ApprovalsPageClient } from "./page.client";

export const metadata: Metadata = {
  title: "Approvals | EasyInvoicePDF.com",
  // Saved invoices are personal, nothing to index here
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ApprovalsPageClient />;
}
