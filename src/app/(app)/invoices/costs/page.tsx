import type { Metadata } from "next";
import { CostsPageClient } from "./page.client";

export const metadata: Metadata = {
  title: "Costs and margin | EasyInvoicePDF.com",
  // Costs are personal, nothing to index here
  robots: { index: false, follow: false },
};

export default function Page() {
  return <CostsPageClient />;
}
