"use client";

import {
  deleteTimesheetRecordAction,
  getTimesheetRecordsAction,
  saveTimesheetRecordAction,
} from "@/actions/timesheet-records-action";
import type {
  TimesheetRecord,
  TimesheetRecordInput,
} from "@/app/schema/timesheet-record";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toLedger, type LedgerRow } from "@/lib/invoice-ledger";
import {
  likelyMonthFor,
  monthName,
  sortRecords,
  timesheetSummary,
  timesheetsToCsv,
} from "@/lib/timesheet-log";
import {
  ClipboardCheck,
  Download,
  FileQuestion,
  Hourglass,
  Plus,
  Send,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { KpiCard } from "../components/kpi-card";
import { EmptyCard, PageHeader } from "../components/page-header";
import {
  TimesheetDialog,
  type TimesheetDraft,
} from "../components/timesheet-dialog";
import { TimesheetDropzone } from "../components/timesheet-dropzone";
import { hoursLabel, TimesheetTable } from "../components/timesheet-table";
import { WorkHoursSection } from "../components/work-hours-section";
import { dayLabel, plural } from "../format";
import { useInvoiceBook } from "../use-invoice-book";

const MISSING_SHOWN = 5;

function downloadCsv(records: TimesheetRecord[], today: string) {
  // The BOM makes Excel read the file as UTF-8
  const blob = new Blob([`﻿${timesheetsToCsv(records)}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `sent-timesheets-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Timesheets: a record of which timesheet went to which client and when, and
 * whether the client has confirmed the hours.
 */
export function TimesheetsPageClient() {
  const book = useInvoiceBook();
  const { today } = book;
  const [records, setRecords] = useState<TimesheetRecord[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TimesheetDraft | null>(null);
  const [toDelete, setToDelete] = useState<TimesheetRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [text, setText] = useState("");
  const [showAllMissing, setShowAllMissing] = useState(false);

  useEffect(() => {
    const load = async () => {
      const result = await getTimesheetRecordsAction();

      if (!result.ok || !result.data) {
        setLoadError(result.error ?? "Could not load your timesheets.");
        setRecords([]);

        return;
      }

      setRecords(result.data.records);
    };

    void load();
  }, []);

  // Every currency: a timesheet is about hours, not about an amount
  const invoiceRows = useMemo(
    () =>
      toLedger(book.invoices, today)
        .filter((row) => row.status !== "Draft" && row.number)
        .sort((a, b) => b.issued.localeCompare(a.issued)),
    [book.invoices, today],
  );
  const sorted = useMemo(() => sortRecords(records ?? []), [records]);
  const summary = useMemo(
    () => timesheetSummary(sorted, invoiceRows, today),
    [sorted, invoiceRows, today],
  );
  const clients = useMemo(
    () =>
      [
        ...new Set(
          [
            ...sorted.map((record) => record.client),
            ...invoiceRows.map((row) => row.buyer),
          ].filter(Boolean),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [sorted, invoiceRows],
  );
  const shown = useMemo(() => {
    const term = text.trim().toLowerCase();

    return term
      ? sorted.filter((record) =>
          [
            record.client,
            record.month,
            monthName(record.month),
            record.invoiceNumber,
            record.sentTo,
            record.note,
          ]
            .join(" ")
            .toLowerCase()
            .includes(term),
        )
      : sorted;
  }, [sorted, text]);

  if (book.isLoading || records === null) {
    return null;
  }

  const newDraft = (row?: LedgerRow): TimesheetDraft => ({
    month: row ? likelyMonthFor(row.issued) : likelyMonthFor(today),
    client: row?.buyer ?? "",
    hours: row?.hours ? String(row.hours) : "",
    // Timesheet and invoice usually go out together; the field stays editable
    sentOn: row?.issued && row.issued <= today ? row.issued : today,
    sentTo: "",
    channel: "email",
    invoiceNumber: row?.number ?? "",
    confirmedOn: "",
    note: "",
  });

  const editDraft = (record: TimesheetRecord): TimesheetDraft => ({
    id: record.id,
    month: record.month,
    client: record.client,
    hours: String(record.hours),
    sentOn: record.sentOn,
    sentTo: record.sentTo ?? "",
    channel: record.channel,
    invoiceNumber: record.invoiceNumber ?? "",
    confirmedOn: record.confirmedOn ?? "",
    note: record.note ?? "",
  });

  const save = async (
    input: TimesheetRecordInput,
    id: string | undefined,
    message: string,
  ) => {
    if (isSaving) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await saveTimesheetRecordAction({ id, record: input });

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not save the timesheet entry");

        return;
      }

      const saved = result.data.record;

      setRecords((current) =>
        id
          ? (current ?? []).map((record) => (record.id === id ? saved : record))
          : [...(current ?? []), saved],
      );
      setDraft(null);
      toast.success(message);
    } finally {
      setIsSaving(false);
    }
  };

  const confirmToday = (record: TimesheetRecord) =>
    void save(
      {
        month: record.month,
        client: record.client,
        hours: record.hours,
        sentOn: record.sentOn,
        sentTo: record.sentTo,
        channel: record.channel,
        invoiceNumber: record.invoiceNumber,
        confirmedOn: today,
        note: record.note,
      },
      record.id,
      `${monthName(record.month)} confirmed by ${record.client}`,
    );

  const remove = async () => {
    if (!toDelete || isSaving) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await deleteTimesheetRecordAction(toDelete.id);

      if (!result.ok) {
        toast.error(result.error ?? "Could not delete the timesheet entry");

        return;
      }

      setRecords((current) =>
        (current ?? []).filter((record) => record.id !== toDelete.id),
      );
      setToDelete(null);
      toast.success("Timesheet entry deleted");
    } finally {
      setIsSaving(false);
    }
  };

  const missing = showAllMissing
    ? summary.missing
    : summary.missing.slice(0, MISSING_SHOWN);
  const error = book.loadError ?? loadError;

  return (
    <div className="px-4 pb-10 pt-4 lg:px-7 lg:pt-5">
      <PageHeader
        title="Timesheets"
        subtitle="Which timesheet went to which client, when, and whether the client confirmed the hours."
      >
        {sorted.length > 0 ? (
          <Button
            _variant="outline"
            className="h-10 rounded-[12px]"
            onClick={() => downloadCsv(shown, today)}
          >
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
        ) : null}
        <Button
          className="h-10 rounded-[12px]"
          onClick={() => setDraft(newDraft())}
        >
          <Plus className="mr-2 h-4 w-4" />
          Log sent timesheet
        </Button>
      </PageHeader>

      {error ? (
        <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
          {error}
        </p>
      ) : null}

      <WorkHoursSection today={today} />

      <h2 className="mt-8 text-[18px] font-bold tracking-[-0.02em] text-ink">
        Sent to the client
      </h2>

      <TimesheetDropzone
        records={sorted}
        invoices={invoiceRows}
        clients={clients}
        today={today}
        onLogged={(record) =>
          setRecords((current) => [...(current ?? []), record])
        }
      />

      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Send}
          tone="accent"
          label={`Sent in ${summary.year}`}
          value={plural(summary.sentCount, "timesheet")}
          rows={[
            { label: "Hours", value: hoursLabel(summary.sentHours) },
            { label: "Clients", value: String(summary.clientCount) },
          ]}
        />
        <KpiCard
          icon={Hourglass}
          tone={(summary.oldestWaitingDays ?? 0) > 14 ? "amber" : "grey"}
          label="Waiting for confirmation"
          value={String(summary.waiting.length)}
          rows={[
            {
              label: "Longest wait",
              value:
                summary.oldestWaitingDays === null
                  ? "—"
                  : plural(summary.oldestWaitingDays, "day"),
            },
            { label: "Client", value: summary.waiting[0]?.client ?? "—" },
          ]}
        />
        <KpiCard
          icon={ClipboardCheck}
          tone="green"
          label={`Hours confirmed in ${summary.year}`}
          value={hoursLabel(summary.confirmedHours)}
          rows={[
            { label: "Timesheets", value: String(summary.confirmedCount) },
            {
              label: "Average days to confirm",
              value:
                summary.averageDaysToConfirm === null
                  ? "—"
                  : String(summary.averageDaysToConfirm),
            },
          ]}
        />
        <KpiCard
          icon={FileQuestion}
          tone={summary.missing.length > 0 ? "amber" : "teal"}
          label="Invoices without a timesheet"
          value={String(summary.missing.length)}
          rows={[
            { label: "Oldest", value: summary.missing[0]?.number ?? "—" },
            { label: "Client", value: summary.missing[0]?.buyer || "—" },
          ]}
        />
      </div>

      {summary.missing.length > 0 ? (
        <section className="card mt-4 p-5" data-section="missing">
          <h2 className="text-[16px] font-semibold text-ink">
            Invoices with no timesheet on record
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            If a timesheet went out with one of these, log it here.
          </p>
          <ul className="mt-3 divide-y divide-line-soft rounded-[14px] border border-line">
            {missing.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3.5 py-2.5 text-[13.5px]"
              >
                <span className="tabular font-semibold text-ink">
                  {row.number}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-muted">
                  {row.buyer || "No client name"}
                </span>
                <span className="tabular text-[12.5px] text-ink-soft">
                  {dayLabel(row.issued)}
                  {row.hours ? ` · ${hoursLabel(row.hours)} h` : ""}
                </span>
                <Button
                  _variant="outline"
                  _size="sm"
                  onClick={() => setDraft(newDraft(row))}
                >
                  Log timesheet
                </Button>
              </li>
            ))}
          </ul>
          {summary.missing.length > MISSING_SHOWN ? (
            <button
              type="button"
              className="focus-ring mt-3 rounded-[8px] text-[12.5px] font-semibold text-brand-600 hover:underline"
              onClick={() => setShowAllMissing((value) => !value)}
            >
              {showAllMissing
                ? "Show fewer"
                : `Show all ${summary.missing.length}`}
            </button>
          ) : null}
        </section>
      ) : null}

      {sorted.length === 0 ? (
        <EmptyCard
          title="No timesheet logged yet"
          text="Each time you send a timesheet to a client, drop its PDF above. It is logged with the month, the hours and today as the day it went out."
        />
      ) : (
        <TimesheetTable
          records={shown}
          today={today}
          isSaving={isSaving}
          text={text}
          onTextChange={setText}
          onConfirm={confirmToday}
          onEdit={(record) => setDraft(editDraft(record))}
          onDelete={setToDelete}
        />
      )}

      {draft ? (
        <TimesheetDialog
          key={draft.id ?? `new-${draft.invoiceNumber}`}
          draft={draft}
          invoices={invoiceRows}
          clients={clients}
          today={today}
          isSaving={isSaving}
          onCancel={() => setDraft(null)}
          onSave={(input, id) =>
            void save(
              input,
              id,
              id
                ? "Timesheet entry updated"
                : `${monthName(input.month)} timesheet for ${input.client} logged`,
            )
          }
        />
      ) : null}

      <Dialog
        open={Boolean(toDelete)}
        onOpenChange={(open) => !open && setToDelete(null)}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete this entry?</DialogTitle>
            <DialogDescription>
              {toDelete
                ? `${monthName(toDelete.month)} · ${toDelete.client} · ${hoursLabel(toDelete.hours)} hours. This only removes the record here, and it cannot be undone.`
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button _variant="outline" onClick={() => setToDelete(null)}>
              Cancel
            </Button>
            <Button
              _variant="destructive"
              disabled={isSaving}
              onClick={() => void remove()}
            >
              {isSaving ? "Deleting..." : "Delete entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
