"use client";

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
import type { LedgerRow } from "@/lib/invoice-ledger";
import { useState } from "react";
import { money } from "../format";

/**
 * Asks for the day the money arrived, because that date drives "paid this
 * year" and the days-to-pay average. Defaults to today.
 *
 * Render it with the invoice id as `key`, so the date starts at today again
 * for each invoice.
 */
export function MarkPaidDialog({
  row,
  today,
  isSaving,
  onCancel,
  onConfirm,
}: {
  row: LedgerRow | null;
  today: string;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: (paidOn: string) => void;
}) {
  const [paidOn, setPaidOn] = useState(today);

  const isBeforeIssue = Boolean(row && paidOn && paidOn < row.issued);
  const isInFuture = paidOn > today;
  const canConfirm = Boolean(paidOn) && !isInFuture && !isSaving;

  return (
    <Dialog open={Boolean(row)} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Mark as paid</DialogTitle>
          <DialogDescription>
            {row
              ? `${row.number || "Untitled"} · ${row.buyer || "No client name"} · ${money(row.cents, row.currency)}`
              : null}
          </DialogDescription>
        </DialogHeader>

        <form
          id="mark-paid-form"
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();

            if (canConfirm) {
              onConfirm(paidOn);
            }
          }}
        >
          <Label htmlFor="paid-on">Payment received on</Label>
          <Input
            id="paid-on"
            type="date"
            value={paidOn}
            max={today}
            required
            onChange={(event) => setPaidOn(event.target.value)}
          />
          {isInFuture ? (
            <p className="text-[12.5px] text-bad">
              The payment date cannot be in the future.
            </p>
          ) : isBeforeIssue ? (
            <p className="text-[12.5px] text-warn">
              This is before the invoice was issued. Save it if that is right.
            </p>
          ) : null}
        </form>

        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" form="mark-paid-form" disabled={!canConfirm}>
            {isSaving ? "Saving..." : "Mark as paid"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
