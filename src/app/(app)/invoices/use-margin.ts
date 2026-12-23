"use client";

import { getCostsAction } from "@/actions/costs-action";
import { getWorkHoursAction } from "@/actions/work-hours-action";
import type { CostBook } from "@/app/schema/costs";
import type { FxRate } from "@/app/schema/fx-rates";
import type { SavedInvoice } from "@/app/schema/saved-invoice";
import type { WorkHours } from "@/app/schema/work-hours";
import { marginBook, type ExchangeRates } from "@/lib/costs";
import { mainCurrency, toLedger } from "@/lib/invoice-ledger";
import { useEffect, useMemo, useState } from "react";

/**
 * Loads costs and worked hours and sets them against the invoices. Everything
 * is turned into the currency most invoices are in.
 */
export function useMargin(invoices: SavedInvoice[], today: string) {
  const [book, setBook] = useState<CostBook | null>(null);
  const [work, setWork] = useState<WorkHours | null>(null);
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  const [usdEur, setUsdEur] = useState<FxRate | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const [costs, hours] = await Promise.all([
        getCostsAction(),
        getWorkHoursAction(),
      ]);

      if (!costs.ok || !costs.data || !hours.ok || !hours.data) {
        setLoadError(
          costs.error ?? hours.error ?? "Could not load your costs.",
        );

        return;
      }

      setRates(costs.rates);
      setUsdEur(costs.usdEur);
      setWork(hours.data);
      setBook(costs.data);
    };

    load().catch(() => setLoadError("Could not load your costs."));
  }, []);

  const ledger = useMemo(() => toLedger(invoices, today), [invoices, today]);
  const currency = mainCurrency(ledger) ?? "USD";
  const margin = useMemo(
    () =>
      book && work
        ? marginBook({
            rows: ledger,
            work,
            costs: book.costs,
            taxPercent: book.taxPercent,
            rates,
            currency,
            today,
          })
        : null,
    [book, work, ledger, rates, currency, today],
  );

  return { book, setBook, rates, usdEur, margin, currency, loadError };
}
