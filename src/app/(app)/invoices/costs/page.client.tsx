"use client";

import {
  dismissCategoryAction,
  removeCostAction,
  saveCostAction,
  setTaxPercentAction,
} from "@/actions/costs-action";
import type { Cost, CostBook } from "@/app/schema/costs";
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
import { monthName } from "@/lib/timesheet-log";
import { Clock, PiggyBank, Plus, Receipt, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CostChecklist } from "../components/cost-checklist";
import {
  CostDialog,
  TaxDialog,
  type CostDraft,
} from "../components/cost-dialogs";
import { CostList } from "../components/cost-list";
import { EurEstimateNote } from "../components/eur-estimate-note";
import { KpiCard } from "../components/kpi-card";
import { MarginChart, percent } from "../components/margin-chart";
import { EmptyCard, PageHeader } from "../components/page-header";
import { hoursLabel } from "../components/timesheet-table";
import { eurEstimate, money } from "../format";
import { useInvoiceBook } from "../use-invoice-book";
import { useMargin } from "../use-margin";

export function CostsPageClient() {
  const {
    isLoading,
    invoices,
    today,
    loadError: invoiceError,
  } = useInvoiceBook();
  const { book, setBook, rates, usdEur, margin, currency, loadError } =
    useMargin(invoices, today);
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [draft, setDraft] = useState<CostDraft | null>(null);
  const [toRemove, setToRemove] = useState<Cost | null>(null);
  const [isTaxOpen, setIsTaxOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (
    id: string,
    action: () => Promise<{ ok: boolean; data?: CostBook; error?: string }>,
    done: string,
  ) => {
    if (busy) {
      return;
    }

    setBusy(id);

    try {
      const result = await action();

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not save that");

        return;
      }

      setBook(result.data);
      setDraft(null);
      setIsTaxOpen(false);
      toast.success(done);
    } catch {
      toast.error("Could not reach the server. Nothing was saved.");
    } finally {
      setBusy(null);
    }
  };

  const error = invoiceError ?? loadError;

  if (error) {
    return (
      <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
        <PageHeader title="Costs and margin" subtitle="Not loaded" />
        <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
          {error}
        </p>
      </div>
    );
  }

  if (isLoading || !book || !margin) {
    return null;
  }

  const current = today.slice(0, 7);
  const shown =
    margin.months.find(({ month }) => month === chosenMonth) ??
    margin.months.find(({ month }) => month === current) ??
    margin.months[0];
  const finished = margin.months.filter(({ kind }) => kind === "invoiced");
  const billed = finished.reduce((sum, item) => sum + item.earned, 0);
  const kept = finished.reduce((sum, item) => sum + item.left, 0);
  const before = margin.months[margin.months.indexOf(shown) - 1];
  const expectedLeft =
    shown.expected === null ? null : shown.expected - shown.costs;
  const perHour = shown.hours > 0 ? shown.left / shown.hours : null;
  const isForecast = shown.kind === "forecast";
  // The money arrives in euros; the figures themselves stay in dollars
  const hasEurEstimate = currency === "USD";
  const leftInEur = eurEstimate(shown.left - shown.tax, currency, usdEur);
  const earnedInEur = eurEstimate(shown.earned, currency, usdEur);

  return (
    <>
      <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
        <PageHeader
          title="Costs and margin"
          subtitle={`${monthName(shown.month)} · ${
            isForecast
              ? "predicted"
              : shown.kind === "invoiced"
                ? "billed"
                : "not billed yet"
          } · all figures in ${currency}`}
        >
          <Button
            _variant="outline"
            className="h-10 rounded-[12px]"
            onClick={() => setIsTaxOpen(true)}
          >
            {book.taxPercent === null
              ? "Set tax percentage"
              : `Tax: ${book.taxPercent} %`}
          </Button>
          <Button
            className="h-10 rounded-[12px]"
            onClick={() => setDraft({ from: current })}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add a cost
          </Button>
        </PageHeader>

        {margin.unconverted.length > 0 ? (
          <p className="mt-5 rounded-[14px] border border-warn-line bg-warn-tint p-4 text-[13.5px] text-warn">
            There is no exchange rate for {margin.unconverted.join(", ")} right
            now, so those amounts are missing from the figures below.
          </p>
        ) : null}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            icon={Wallet}
            tone="green"
            label={
              book.taxPercent === null
                ? "Left over, before tax"
                : "Left over, after tax"
            }
            value={money(shown.left - shown.tax, currency)}
            sub={leftInEur ? `${leftInEur} · estimate` : undefined}
            rows={[
              {
                label: shown.kind === "worked" ? "Earned so far" : "Earned",
                value: money(shown.earned, currency),
              },
              ...(earnedInEur
                ? [{ label: "Earned in EUR, estimate", value: earnedInEur }]
                : []),
              book.taxPercent === null
                ? {
                    label: "Tax",
                    value: "not set",
                  }
                : {
                    label: `Put aside, ${book.taxPercent} %`,
                    value: money(shown.tax, currency),
                  },
            ]}
          />
          <KpiCard
            icon={PiggyBank}
            tone="accent"
            label="Margin, before tax"
            value={percent(shown.margin)}
            rows={[
              expectedLeft !== null && shown.expected
                ? {
                    label: "Expected by month end",
                    value: `~${percent(expectedLeft / shown.expected)}`,
                  }
                : {
                    label: before ? monthName(before.month) : "Month before",
                    value: percent(before?.margin ?? null),
                  },
              {
                label: "All billed months",
                value: percent(billed > 0 ? kept / billed : null),
              },
            ]}
          />
          <KpiCard
            icon={Receipt}
            tone="teal"
            label="Costs"
            value={money(shown.costs, currency)}
            rows={[
              {
                label: before ? monthName(before.month) : "Month before",
                value: before ? money(before.costs, currency) : "—",
              },
              {
                label: "Hours to earn them back",
                value: margin.rate
                  ? `${hoursLabel(shown.costs / margin.rate)} h`
                  : "—",
              },
            ]}
          />
          <KpiCard
            icon={Clock}
            tone="grey"
            label="Real hourly rate"
            value={perHour === null ? "—" : money(perHour, currency)}
            rows={[
              expectedLeft !== null && shown.expected && margin.rate
                ? {
                    label: "Expected by month end",
                    value: `~${money((expectedLeft / shown.expected) * margin.rate, currency)}`,
                  }
                : {
                    label: "Rate you bill",
                    value: margin.rate ? money(margin.rate, currency) : "—",
                  },
              {
                label: isForecast ? "Expected hours" : "Hours worked",
                value: hoursLabel(shown.hours),
              },
            ]}
          />
        </div>

        {hasEurEstimate ? <EurEstimateNote rate={usdEur} /> : null}

        <MarginChart
          months={margin.months}
          currency={currency}
          selected={shown.month}
          onSelect={setChosenMonth}
        />

        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_372px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="min-w-0">
            {book.costs.length === 0 ? (
              <EmptyCard
                title="No costs yet"
                text="Add what you pay to be able to work: AI tools, software, an office. Enter each one once and it counts every month."
              />
            ) : (
              <CostList
                costs={book.costs}
                lost={shown.lost}
                month={shown.month}
                currency={currency}
                rates={rates}
                busyId={busy}
                onEdit={setDraft}
                onRemove={setToRemove}
              />
            )}
          </div>
          <div className="min-w-0">
            <CostChecklist
              book={book}
              isBusy={Boolean(busy)}
              onAdd={(category, name) =>
                setDraft({
                  from: current,
                  category,
                  name,
                  every: category === "hardware" ? "year" : "month",
                })
              }
              onDismiss={(category) =>
                void run(
                  category,
                  () => dismissCategoryAction(category),
                  "Removed from the suggestions",
                )
              }
              onSetTax={() => setIsTaxOpen(true)}
            />
          </div>
        </div>
      </div>

      {draft ? (
        <CostDialog
          draft={draft}
          isSaving={Boolean(busy)}
          onCancel={() => setDraft(null)}
          onSave={(cost, id) =>
            void run(
              id ?? "new",
              () => saveCostAction({ cost, id }),
              `${cost.name} saved`,
            )
          }
        />
      ) : null}

      {isTaxOpen ? (
        <TaxDialog
          percent={book.taxPercent}
          isSaving={Boolean(busy)}
          onCancel={() => setIsTaxOpen(false)}
          onSave={(value) =>
            void run(
              "tax",
              () => setTaxPercentAction(value),
              "Tax percentage saved",
            )
          }
        />
      ) : null}

      <AlertDialog
        open={Boolean(toRemove)}
        onOpenChange={(open) => !open && setToRemove(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this cost?</AlertDialogTitle>
            <AlertDialogDescription>
              {toRemove
                ? `"${toRemove.name}" is removed from past months too. If you only stopped paying for it, edit it and set the last month instead.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-bad hover:bg-[#b93a33]"
              onClick={() => {
                if (toRemove) {
                  const { id, name } = toRemove;

                  void run(id, () => removeCostAction(id), `${name} deleted`);
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
