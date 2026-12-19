"use client";

import {
  TIMESHEET_CHANNEL_LABELS,
  type TimesheetRecord,
} from "@/app/schema/timesheet-record";
import { daysBetween } from "@/lib/invoice-ledger";
import { monthName } from "@/lib/timesheet-log";
import { CheckCircle2, Paperclip, Pencil, Search, Trash2 } from "lucide-react";
import { dayLabel, plural } from "../format";

export function hoursLabel(hours: number) {
  return hours.toLocaleString("en", { maximumFractionDigits: 2 });
}

/** The log itself: one row per timesheet sent, newest first. */
export function TimesheetTable({
  records,
  today,
  isSaving,
  text,
  onTextChange,
  onConfirm,
  onEdit,
  onDelete,
}: {
  records: TimesheetRecord[];
  today: string;
  isSaving: boolean;
  text: string;
  onTextChange: (text: string) => void;
  /** Records that the client confirmed the hours today. */
  onConfirm: (record: TimesheetRecord) => void;
  onEdit: (record: TimesheetRecord) => void;
  onDelete: (record: TimesheetRecord) => void;
}) {
  return (
    <section className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold text-ink">
            Sent timesheets
          </h2>
          <p className="mt-0.5 text-[12.5px] text-ink-soft">
            {records.length} {records.length === 1 ? "entry" : "entries"} shown
            ·{" "}
            <span className="tabular">
              {hoursLabel(
                records.reduce((total, record) => total + record.hours, 0),
              )}{" "}
              hours
            </span>
          </p>
        </div>
        <label className="relative w-full sm:w-[260px]">
          <span className="sr-only">Search timesheets</span>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
          <input
            type="search"
            value={text}
            placeholder="Client, month, invoice"
            onChange={(event) => onTextChange(event.target.value)}
            className="focus-ring h-[38px] w-full rounded-[11px] border border-line bg-white pl-9 pr-3 text-[13.5px] text-ink placeholder:text-ink-faint"
          />
        </label>
      </div>

      {records.length === 0 ? (
        <p className="border-t border-line-soft p-10 text-center text-[13.5px] text-ink-soft">
          No timesheet matches that search.
        </p>
      ) : (
        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full min-w-[860px] border-collapse text-left text-[13.5px]">
            <thead className="bg-surface text-[12px] text-ink-soft">
              <tr>
                <th className="py-2.5 pl-4 pr-3 font-semibold">Month</th>
                <th className="px-3 py-2.5 font-semibold">Client</th>
                <th className="px-3 py-2.5 text-right font-semibold">Hours</th>
                <th className="px-3 py-2.5 font-semibold">Sent</th>
                <th className="px-3 py-2.5 font-semibold">Invoice</th>
                <th className="px-3 py-2.5 font-semibold">Confirmation</th>
                <th className="py-2.5 pl-3 pr-4 text-right font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr
                  key={record.id}
                  data-record={record.id}
                  className="border-t border-line-soft align-top"
                >
                  <td className="py-3 pl-4 pr-3 font-semibold text-ink">
                    {monthName(record.month)}
                    {record.fileName ? (
                      <a
                        href={`/api/timesheet-files/${record.id}`}
                        download
                        data-file
                        title={`Download ${record.fileName}`}
                        className="focus-ring mt-0.5 flex max-w-[190px] items-center gap-1 rounded-[6px] text-[12px] font-medium text-brand-600 hover:underline"
                      >
                        <Paperclip
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{record.fileName}</span>
                      </a>
                    ) : null}
                  </td>
                  <td className="max-w-[220px] px-3 py-3 text-ink-muted">
                    <span className="block truncate">{record.client}</span>
                    {record.note ? (
                      <span className="mt-0.5 block text-pretty text-[12px] text-ink-soft">
                        {record.note}
                      </span>
                    ) : null}
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3 text-right font-semibold text-ink">
                    {hoursLabel(record.hours)}
                  </td>
                  <td className="px-3 py-3 text-ink-muted">
                    <span className="tabular block whitespace-nowrap">
                      {dayLabel(record.sentOn)}
                    </span>
                    <span className="block max-w-[220px] truncate text-[12px] text-ink-soft">
                      {TIMESHEET_CHANNEL_LABELS[record.channel]}
                      {record.sentTo ? ` · ${record.sentTo}` : ""}
                    </span>
                  </td>
                  <td className="tabular whitespace-nowrap px-3 py-3 text-ink-muted">
                    {record.invoiceNumber ?? "—"}
                  </td>
                  <td className="px-3 py-3">
                    {record.confirmedOn ? (
                      <span
                        data-confirmation="confirmed"
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-ok-tint px-2.5 py-1 text-[12px] font-semibold text-ok"
                      >
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Confirmed {dayLabel(record.confirmedOn)}
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <span
                          data-confirmation="waiting"
                          className="whitespace-nowrap rounded-full bg-warn-tint px-2.5 py-1 text-[12px] font-semibold text-warn"
                        >
                          Waiting{" "}
                          {plural(
                            Math.max(0, daysBetween(record.sentOn, today)),
                            "day",
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => onConfirm(record)}
                          className="focus-ring inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line bg-white px-2.5 text-[12.5px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand-600 disabled:cursor-not-allowed"
                        >
                          Confirmed today
                        </button>
                      </span>
                    )}
                  </td>
                  <td className="py-3 pl-3 pr-4">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit the ${monthName(record.month)} timesheet for ${record.client}`}
                        title="Edit"
                        onClick={() => onEdit(record)}
                        className="focus-ring grid h-8 w-8 place-items-center rounded-[10px] border border-line bg-white text-ink-muted hover:border-line-strong hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete the ${monthName(record.month)} timesheet for ${record.client}`}
                        title="Delete"
                        onClick={() => onDelete(record)}
                        className="focus-ring grid h-8 w-8 place-items-center rounded-[10px] border border-line bg-white text-ink-muted hover:border-bad hover:text-bad"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
