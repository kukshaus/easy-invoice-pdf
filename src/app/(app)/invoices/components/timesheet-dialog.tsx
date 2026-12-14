"use client";

import {
  TIMESHEET_CHANNEL_LABELS,
  TIMESHEET_CHANNELS,
  type TimesheetChannel,
  type TimesheetRecordInput,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectNative } from "@/components/ui/select-native";
import { Textarea } from "@/components/ui/textarea";
import type { LedgerRow } from "@/lib/invoice-ledger";
import { likelyMonthFor } from "@/lib/timesheet-log";
import { useState } from "react";

/** The form's fields as typed; `id` is set when an existing entry is edited. */
export interface TimesheetDraft {
  id?: string;
  month: string;
  client: string;
  hours: string;
  sentOn: string;
  sentTo: string;
  channel: TimesheetChannel;
  invoiceNumber: string;
  confirmedOn: string;
  note: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Logs a timesheet that went to a client, or edits an entry. Render it with a
 * `key` per draft, so the fields start from that draft.
 */
export function TimesheetDialog({
  draft,
  invoices,
  clients,
  today,
  isSaving,
  onCancel,
  onSave,
}: {
  draft: TimesheetDraft;
  invoices: LedgerRow[];
  clients: string[];
  today: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (record: TimesheetRecordInput, id?: string) => void;
}) {
  const [form, setForm] = useState(draft);
  const isNew = !draft.id;

  const set = (fields: Partial<TimesheetDraft>) =>
    setForm((current) => ({ ...current, ...fields }));

  const chooseInvoice = (number: string) => {
    const row = invoices.find((invoice) => invoice.number === number);

    // A new entry takes its starting values from the invoice it belongs to
    if (!row || !isNew) {
      set({ invoiceNumber: number });

      return;
    }

    set({
      invoiceNumber: number,
      client: row.buyer || form.client,
      hours: row.hours ? String(row.hours) : form.hours,
      month: likelyMonthFor(row.issued) || form.month,
    });
  };

  const hours = Number(form.hours.replace(",", "."));
  const errors = {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(form.month)
      ? null
      : "Choose the month the hours were worked in.",
    client: form.client.trim() ? null : "Enter the client.",
    hours:
      form.hours.trim() !== "" &&
      Number.isFinite(hours) &&
      hours >= 0 &&
      hours <= 1000
        ? null
        : "Enter the hours on the timesheet, for example 120.5.",
    sentOn: !DAY.test(form.sentOn)
      ? "Choose the day you sent it."
      : form.sentOn > today
        ? "The sent date cannot be in the future."
        : null,
    confirmedOn: !form.confirmedOn
      ? null
      : !DAY.test(form.confirmedOn) || form.confirmedOn > today
        ? "The confirmation date cannot be in the future."
        : form.confirmedOn < form.sentOn
          ? "The client cannot confirm before the timesheet was sent."
          : null,
  };
  const canSave = !isSaving && Object.values(errors).every((error) => !error);

  // A linked invoice that was deleted since stays selectable, so it is not lost
  const isUnknownInvoice =
    form.invoiceNumber !== "" &&
    !invoices.some((invoice) => invoice.number === form.invoiceNumber);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>
            {isNew ? "Log a sent timesheet" : "Edit timesheet entry"}
          </DialogTitle>
          <DialogDescription>
            Record which timesheet went to which client, and when.
          </DialogDescription>
        </DialogHeader>

        <form
          id="timesheet-form"
          className="grid gap-x-3 gap-y-3.5 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();

            if (!canSave) {
              return;
            }

            onSave(
              {
                month: form.month,
                client: form.client.trim(),
                hours: Math.round(hours * 100) / 100,
                sentOn: form.sentOn,
                sentTo: form.sentTo.trim() || undefined,
                channel: form.channel,
                invoiceNumber: form.invoiceNumber || undefined,
                confirmedOn: form.confirmedOn || undefined,
                note: form.note.trim() || undefined,
              },
              draft.id,
            );
          }}
        >
          <Field label="Invoice it belongs to" id="ts-invoice" wide>
            <SelectNative
              id="ts-invoice"
              value={form.invoiceNumber}
              onChange={(event) => chooseInvoice(event.target.value)}
            >
              <option value="">No invoice yet</option>
              {isUnknownInvoice ? (
                <option value={form.invoiceNumber}>{form.invoiceNumber}</option>
              ) : null}
              {invoices.map((invoice) => (
                <option key={invoice.id} value={invoice.number}>
                  {invoice.number} · {invoice.buyer || "No client name"}
                </option>
              ))}
            </SelectNative>
          </Field>

          <Field label="Month worked" id="ts-month" error={errors.month}>
            <Input
              id="ts-month"
              type="month"
              value={form.month}
              required
              onChange={(event) => set({ month: event.target.value })}
            />
          </Field>

          <Field label="Hours" id="ts-hours" error={errors.hours}>
            <Input
              id="ts-hours"
              inputMode="decimal"
              value={form.hours}
              required
              onChange={(event) => set({ hours: event.target.value })}
            />
          </Field>

          <Field label="Client" id="ts-client" error={errors.client} wide>
            <Input
              id="ts-client"
              list="ts-clients"
              maxLength={120}
              value={form.client}
              required
              onChange={(event) => set({ client: event.target.value })}
            />
            <datalist id="ts-clients">
              {clients.map((client) => (
                <option key={client} value={client} />
              ))}
            </datalist>
          </Field>

          <Field label="Sent on" id="ts-sent-on" error={errors.sentOn}>
            <Input
              id="ts-sent-on"
              type="date"
              max={today}
              value={form.sentOn}
              required
              onChange={(event) => set({ sentOn: event.target.value })}
            />
          </Field>

          <Field label="Sent by" id="ts-channel">
            <SelectNative
              id="ts-channel"
              value={form.channel}
              onChange={(event) =>
                set({ channel: event.target.value as TimesheetChannel })
              }
            >
              {TIMESHEET_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {TIMESHEET_CHANNEL_LABELS[channel]}
                </option>
              ))}
            </SelectNative>
          </Field>

          <Field label="Sent to (person or address)" id="ts-sent-to" wide>
            <Input
              id="ts-sent-to"
              maxLength={200}
              value={form.sentTo}
              onChange={(event) => set({ sentTo: event.target.value })}
            />
          </Field>

          <Field
            label="Client confirmed on (leave empty while waiting)"
            id="ts-confirmed-on"
            error={errors.confirmedOn}
            wide
          >
            <Input
              id="ts-confirmed-on"
              type="date"
              max={today}
              className="sm:w-[200px]"
              value={form.confirmedOn}
              onChange={(event) => set({ confirmedOn: event.target.value })}
            />
          </Field>

          <Field label="Note" id="ts-note" wide>
            <Textarea
              id="ts-note"
              maxLength={500}
              className="min-h-[64px]"
              value={form.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </Field>
        </form>

        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" form="timesheet-form" disabled={!canSave}>
            {isSaving ? "Saving..." : isNew ? "Log timesheet" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  id,
  error,
  wide = false,
  children,
}: {
  label: string;
  id: string;
  error?: string | null;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <Label htmlFor={id}>{label}</Label>
      <div className="mt-1.5">{children}</div>
      {error ? <p className="mt-1 text-[12.5px] text-bad">{error}</p> : null}
    </div>
  );
}
