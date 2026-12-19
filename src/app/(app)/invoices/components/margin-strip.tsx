"use client";

import type { SavedInvoice } from "@/app/schema/saved-invoice";
import type { MarginMonth } from "@/lib/costs";
import { monthName } from "@/lib/timesheet-log";
import { ArrowUpRight, PiggyBank } from "lucide-react";
import Link from "next/link";
import { money } from "../format";
import { useMargin } from "../use-margin";
import { IconTile } from "./kpi-card";
import { percent } from "./margin-chart";

/** This month and the last billed one on the dashboard, after costs. */
export function MarginStrip({
  invoices,
  today,
}: {
  invoices: SavedInvoice[];
  today: string;
}) {
  const { book, margin, currency, loadError } = useMargin(invoices, today);

  if (loadError || !book || !margin) {
    return null;
  }

  const running = margin.months.find(
    ({ month, kind }) => month === today.slice(0, 7) && kind === "worked",
  );
  const billed = margin.months.filter(({ kind }) => kind === "invoiced").pop();
  const figures = [billed, running].filter(
    (item): item is MarginMonth => item !== undefined,
  );

  return (
    <Link
      href="/invoices/costs"
      data-section="margin-strip"
      className="focus-ring card mt-4 flex flex-wrap items-center gap-x-8 gap-y-4 p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lift"
    >
      <span className="flex items-center gap-3">
        <IconTile icon={PiggyBank} tone="teal" />
        <span>
          <span className="block text-[13.5px] font-semibold text-ink-muted">
            What you keep
          </span>
          <span className="block text-[12.5px] text-ink-soft">
            {book.costs.length === 0
              ? "Add your costs to see your margin"
              : book.taxPercent === null
                ? "After costs, before tax"
                : "After costs and tax"}
          </span>
        </span>
      </span>
      {book.costs.length > 0
        ? figures.map((item) => (
            <span key={item.month}>
              <span className="tabular block text-[20px] font-bold leading-6 tracking-[-0.02em] text-ink">
                {money(item.left - item.tax, currency)}
              </span>
              <span className="block text-[12.5px] text-ink-soft">
                {monthName(item.month)}
                {item.kind === "worked" ? " so far" : ""} ·{" "}
                {money(item.costs, currency)} costs · {percent(item.margin)}{" "}
                margin
              </span>
            </span>
          ))
        : null}
      <ArrowUpRight
        className="ml-auto h-4 w-4 text-ink-soft"
        aria-hidden="true"
      />
    </Link>
  );
}
