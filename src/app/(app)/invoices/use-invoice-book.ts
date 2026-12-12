"use client";

import { getInvoicesAction } from "@/actions/saved-invoices-action";
import type { SavedInvoice } from "@/app/schema/saved-invoice";
import { currenciesOf, mainCurrency, toLedger } from "@/lib/invoice-ledger";
import { useCallback, useEffect, useMemo, useState } from "react";
import { localToday } from "./format";

/**
 * Loads the saved invoices once and derives the ledger for one currency, for
 * the views next to the invoice list (approvals, reconciliation, audit trail).
 */
export function useInvoiceBook() {
  const [invoices, setInvoices] = useState<SavedInvoice[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  // Fixed for the visit, so a figure cannot change under the cursor at midnight
  const [today] = useState(localToday);

  useEffect(() => {
    const load = async () => {
      const result = await getInvoicesAction();

      if (!result.ok || !result.data) {
        setLoadError(result.error ?? "Could not load your invoices.");
        setInvoices([]);

        return;
      }

      setInvoices(result.data.invoices);
    };

    void load();
  }, []);

  const ledger = useMemo(
    () => toLedger(invoices ?? [], today),
    [invoices, today],
  );
  const currencies = useMemo(() => currenciesOf(ledger), [ledger]);
  const currency =
    chosenCurrency && currencies.includes(chosenCurrency)
      ? chosenCurrency
      : (mainCurrency(ledger) ?? "USD");
  const rows = useMemo(
    () => ledger.filter((row) => row.currency === currency),
    [ledger, currency],
  );
  const byId = useMemo(
    () => new Map((invoices ?? []).map((invoice) => [invoice.id, invoice])),
    [invoices],
  );

  const replaceInvoice = useCallback((updated: SavedInvoice) => {
    setInvoices((current) =>
      (current ?? []).map((invoice) =>
        invoice.id === updated.id ? updated : invoice,
      ),
    );
  }, []);

  return {
    isLoading: invoices === null,
    invoices: invoices ?? [],
    loadError,
    today,
    rows,
    byId,
    currency,
    currencies,
    setCurrency: setChosenCurrency,
    replaceInvoice,
  };
}
