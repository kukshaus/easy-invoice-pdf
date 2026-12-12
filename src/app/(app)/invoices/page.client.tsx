"use client";

import {
  deleteInvoiceAction,
  getInvoicesAction,
  importInvoicesAction,
  setPaymentStateAction,
} from "@/actions/saved-invoices-action";
import { PDF_DATA_LOCAL_STORAGE_KEY, type InvoiceData } from "@/app/schema";
import type { PaymentState, SavedInvoice } from "@/app/schema/saved-invoice";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  byClient,
  currenciesOf,
  mainCurrency,
  monthlyInvoiced,
  queryLedger,
  summarize,
  toLedger,
  type LedgerQuery,
  type LedgerRow,
} from "@/lib/invoice-ledger";
import { clearLegacyInvoices, getLegacyInvoices } from "@/lib/saved-invoices";
import { umamiTrackEvent } from "@/lib/umami-analytics-track-event";
import { cn } from "@/lib/utils";
import * as Sentry from "@sentry/nextjs";
import {
  AlertTriangle,
  CircleDollarSign,
  Download,
  FilePlus2,
  FileText,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AccessKeyPanel } from "./access-key-panel";
import { Attention } from "./components/attention";
import { Insights } from "./components/insights";
import { InvoiceTable } from "./components/invoice-table";
import { KpiCard } from "./components/kpi-card";
import { MarkPaidDialog } from "./components/mark-paid-dialog";
import { MonthChart } from "./components/month-chart";
import { downloadLedgerCsv } from "./export-csv";
import { localToday, money, monthLabel, plural } from "./format";

const DEFAULT_QUERY: LedgerQuery = {
  status: null,
  text: "",
  sort: "due",
  ids: null,
};

export function InvoicesPageClient() {
  const [invoices, setInvoices] = useState<SavedInvoice[] | null>(null);
  const [accessKey, setAccessKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [legacyInvoices, setLegacyInvoices] = useState<SavedInvoice[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [query, setQuery] = useState<LedgerQuery>(DEFAULT_QUERY);
  const [month, setMonth] = useState<string | null>(null);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  const [rowToPay, setRowToPay] = useState<LedgerRow | null>(null);
  const [rowToDelete, setRowToDelete] = useState<LedgerRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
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

      setAccessKey(result.data.accessKey);
      setInvoices(result.data.invoices);

      // Invoices saved before storage moved to the server are still sitting in
      // this browser, so offer to move them across once
      const stored = getLegacyInvoices();
      const storedIds = new Set(result.data.invoices.map(({ id }) => id));

      setLegacyInvoices(stored.filter(({ id }) => !storedIds.has(id)));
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
  const summary = useMemo(() => summarize(rows, today), [rows, today]);
  const months = useMemo(() => monthlyInvoiced(rows, today), [rows, today]);
  const clients = useMemo(() => byClient(rows), [rows]);
  const byId = useMemo(
    () => new Map((invoices ?? []).map((invoice) => [invoice.id, invoice])),
    [invoices],
  );

  const monthIds = month
    ? (months.find((bucket) => bucket.month === month)?.ids ?? [])
    : null;
  const shown = useMemo(
    () => queryLedger(rows, { ...query, ids: monthIds }),
    // monthIds is derived from month and months
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, query, month, months],
  );

  const year = today.slice(0, 4);

  const handleImportLegacy = async () => {
    if (isImporting) {
      return;
    }

    setIsImporting(true);

    try {
      const result = await importInvoicesAction(legacyInvoices);

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not import your local invoices");

        return;
      }

      const refreshed = await getInvoicesAction();

      if (refreshed.ok && refreshed.data) {
        setAccessKey(refreshed.data.accessKey);
        setInvoices(refreshed.data.invoices);
      }

      clearLegacyInvoices();
      setLegacyInvoices([]);

      toast.success(
        `Moved ${plural(result.data.imported, "invoice")} to your account key`,
      );
    } finally {
      setIsImporting(false);
    }
  };

  /**
   * Opening a saved invoice replaces the working draft and returns to the
   * editor, which reads that same localStorage key on mount.
   */
  const openInEditor = (data: InvoiceData, label: string) => {
    try {
      localStorage.setItem(PDF_DATA_LOCAL_STORAGE_KEY, JSON.stringify(data));

      umamiTrackEvent("open_saved_invoice");

      // Full navigation so the editor re-reads localStorage rather than
      // restoring cached client state
      window.location.href = `/?template=${data.template}`;
    } catch (error) {
      console.error("Failed to open saved invoice:", error);
      toast.error(`Failed to open ${label}`);

      Sentry.captureException(error);
    }
  };

  const changeState = async (
    row: LedgerRow,
    state: PaymentState,
    paidOn?: string,
  ) => {
    if (busyId) {
      return;
    }

    setBusyId(row.id);

    try {
      const result = await setPaymentStateAction({ id: row.id, state, paidOn });

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not change the status");

        return;
      }

      const updated = result.data.invoice;

      setInvoices((current) =>
        (current ?? []).map((invoice) =>
          invoice.id === updated.id ? updated : invoice,
        ),
      );
      setRowToPay(null);

      const label = row.number || "Invoice";

      toast.success(
        state === "paid"
          ? `${label} marked as paid`
          : state === "draft"
            ? `${label} marked as draft`
            : `${label} is waiting for payment`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!rowToDelete) {
      return;
    }

    const { id } = rowToDelete;
    const result = await deleteInvoiceAction(id);

    setRowToDelete(null);

    if (!result.ok) {
      toast.error(result.error ?? "Failed to delete the invoice");

      return;
    }

    setInvoices((current) =>
      (current ?? []).filter((invoice) => invoice.id !== id),
    );

    toast.success("Invoice deleted");
  };

  const showStatus = (status: LedgerQuery["status"]) => {
    setMonth(null);
    setQuery({ ...DEFAULT_QUERY, status });
    document
      .getElementById("all-invoices")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Render nothing until the first load resolves
  if (!invoices) {
    return null;
  }

  const hasInvoices = invoices.length > 0;
  const unpaidCount = summary.counts.Open + summary.counts.Overdue;

  return (
    <>
      <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <h1 className="truncate text-[24px] font-bold leading-[30px] tracking-[-0.025em] text-ink lg:text-[27px] lg:leading-[34px]">
              Invoices
            </h1>
            <p className="mt-0.5 text-[13.5px] text-ink-soft">
              {hasInvoices
                ? `${plural(rows.length, "invoice")} · ${money(summary.outstandingCents, currency)} waiting for payment`
                : "No saved invoices yet"}
            </p>
          </div>

          {currencies.length > 1 ? (
            <div
              role="group"
              aria-label="Currency"
              className="flex rounded-[12px] border border-line bg-white p-1"
            >
              {currencies.map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={code === currency}
                  onClick={() => {
                    setChosenCurrency(code);
                    setMonth(null);
                  }}
                  className={cn(
                    "focus-ring h-8 rounded-[9px] px-3 text-[12.5px] font-semibold",
                    code === currency
                      ? "bg-rail text-white"
                      : "text-ink-muted hover:bg-surface",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          ) : null}

          {hasInvoices ? (
            <Button
              _variant="outline"
              className="h-10 rounded-[12px]"
              onClick={() => downloadLedgerCsv(shown, today)}
            >
              <Download className="mr-2 h-4 w-4" />
              Export CSV
            </Button>
          ) : null}

          <Button
            asChild
            className="h-10 rounded-[12px] shadow-[0_6px_14px_-6px_rgb(69_83_222/0.55)]"
          >
            <Link href="/">
              <FilePlus2 className="mr-2 h-4 w-4" />
              Open the editor
            </Link>
          </Button>
        </header>

        {loadError ? (
          <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
            {loadError}
          </p>
        ) : null}

        {legacyInvoices.length > 0 ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-brand-200 bg-brand-50 p-4">
            <p className="text-[13.5px] text-brand-700">
              {plural(legacyInvoices.length, "invoice")} saved in this browser
              before invoices moved to server storage.
            </p>
            <Button
              _size="sm"
              onClick={() => void handleImportLegacy()}
              disabled={isImporting}
            >
              {isImporting ? "Moving..." : "Move them to my account key"}
            </Button>
          </div>
        ) : null}

        {hasInvoices ? (
          <>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                icon={Wallet}
                tone="accent"
                label="Waiting for payment"
                value={money(summary.outstandingCents, currency)}
                rows={[
                  { label: "Invoices", value: String(unpaidCount) },
                  {
                    label: "Due within 7 days",
                    value: money(summary.dueSoonCents, currency),
                  },
                ]}
                filter={{
                  label: "Show open invoices",
                  onClick: () => showStatus("Open"),
                }}
              />
              <KpiCard
                icon={AlertTriangle}
                tone={summary.counts.Overdue > 0 ? "amber" : "grey"}
                label="Overdue"
                value={money(summary.overdueCents, currency)}
                rows={[
                  {
                    label: "Invoices",
                    value: String(summary.counts.Overdue),
                  },
                  {
                    label: "Share of unpaid",
                    value:
                      summary.outstandingCents > 0
                        ? `${Math.round((summary.overdueCents / summary.outstandingCents) * 100)} %`
                        : "—",
                  },
                ]}
                filter={{
                  label: "Show overdue invoices",
                  onClick: () => showStatus("Overdue"),
                }}
                isHighlighted={summary.counts.Overdue > 0}
              />
              <KpiCard
                icon={CircleDollarSign}
                tone="green"
                label={`Paid in ${year}`}
                value={money(summary.paidThisYearCents, currency)}
                rows={[
                  {
                    label: "Paid invoices, all time",
                    value: String(summary.counts.Paid),
                  },
                  {
                    label: "Average days to pay",
                    value:
                      summary.averageDaysToPay === null
                        ? "—"
                        : String(summary.averageDaysToPay),
                  },
                ]}
                filter={{
                  label: "Show paid invoices",
                  onClick: () => showStatus("Paid"),
                }}
              />
              <KpiCard
                icon={FileText}
                tone="teal"
                label={`Invoiced in ${year}`}
                value={money(summary.invoicedThisYearCents, currency)}
                rows={[
                  {
                    label: "Hours billed",
                    value:
                      summary.hoursThisYear > 0
                        ? summary.hoursThisYear.toLocaleString("en", {
                            maximumFractionDigits: 2,
                          })
                        : "—",
                  },
                  { label: "Drafts", value: String(summary.counts.Draft) },
                ]}
              />
            </div>

            <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_372px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
              <div className="min-w-0">
                <MonthChart
                  months={months}
                  currency={currency}
                  selected={month}
                  onSelect={setMonth}
                />
              </div>
              <div className="min-w-0">
                <Attention rows={rows} onMarkPaid={setRowToPay} />
              </div>
              <div id="all-invoices" className="min-w-0 scroll-mt-4">
                <InvoiceTable
                  rows={shown}
                  allRows={rows}
                  invoices={byId}
                  query={query}
                  onQueryChange={setQuery}
                  scopeLabel={
                    month
                      ? `Issued in ${monthLabel(month)} ${month.slice(0, 4)}`
                      : null
                  }
                  onClearScope={() => setMonth(null)}
                  busyId={busyId}
                  onOpen={openInEditor}
                  onMarkPaid={setRowToPay}
                  onSetState={(row, state) => void changeState(row, state)}
                  onDelete={setRowToDelete}
                />
              </div>
              <div className="min-w-0">
                <Insights
                  summary={summary}
                  clients={clients}
                  currency={currency}
                  year={year}
                />
              </div>
            </div>
          </>
        ) : (
          <EmptyState />
        )}

        <div className="mt-4">
          <AccessKeyPanel
            accessKey={accessKey}
            onAdopted={(adopted, key) => {
              setInvoices(adopted);
              setAccessKey(key);
              setLoadError(null);
            }}
          />
        </div>

        <p className="mt-4 text-[12.5px] text-ink-soft">
          Invoices are stored on the server against your access key, so they
          survive clearing this browser. Keep the key safe: it is the only way
          back to them. Invoices with no status yet count as sent and waiting
          for payment.
        </p>
      </div>

      <MarkPaidDialog
        key={rowToPay?.id ?? "closed"}
        row={rowToPay}
        today={today}
        isSaving={Boolean(busyId)}
        onCancel={() => setRowToPay(null)}
        onConfirm={(paidOn) =>
          rowToPay ? void changeState(rowToPay, "paid", paidOn) : undefined
        }
      />

      <AlertDialog
        open={Boolean(rowToDelete)}
        onOpenChange={(open) => !open && setRowToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              {rowToDelete
                ? `"${rowToDelete.number}" and all ${plural(rowToDelete.versionCount, "version")} of it will be permanently deleted. This cannot be undone.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setRowToDelete(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleDelete()}
              className="bg-bad hover:bg-[#b93a33]"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function EmptyState() {
  return (
    <div className="card mt-5 p-12 text-center">
      <FileText className="mx-auto h-10 w-10 text-ink-faint" />
      <h2 className="mt-4 text-[16px] font-semibold text-ink">
        No saved invoices yet
      </h2>
      <p className="mx-auto mt-1 max-w-md text-pretty text-[13.5px] text-ink-soft">
        Invoices you save from the editor show up here, with what is still owed,
        what is overdue and what has been paid.
      </p>
      <Button asChild className="mt-6 h-10 rounded-[12px]">
        <Link href="/">
          <FilePlus2 className="mr-2 h-4 w-4" />
          Create an invoice
        </Link>
      </Button>
    </div>
  );
}
