"use client";

import {
  COST_CATEGORIES,
  COST_CATEGORY_LABELS,
  COST_CURRENCIES,
  costInputSchema,
  type Cost,
  type CostInput,
} from "@/app/schema/costs";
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
import { useState } from "react";

/** A typed amount: "1.234,50", "1,234.50", "228.6" and "39 750" all work. */
function toNumber(text: string) {
  const compact = text.replace(/\s/g, "");
  const decimal = /[.,](\d{1,2})$/.exec(compact);
  const whole = (
    decimal ? compact.slice(0, -decimal[0].length) : compact
  ).replace(/[.,]/g, "");

  return /^\d+$/.test(whole) ? Number(`${whole}.${decimal?.[1] ?? "0"}`) : NaN;
}

export type CostDraft = Partial<Cost> & { from: string };

export function CostDialog({
  draft,
  isSaving,
  onCancel,
  onSave,
}: {
  draft: CostDraft;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (cost: CostInput, id: string | null) => void;
}) {
  const [name, setName] = useState(draft.name ?? "");
  const [category, setCategory] = useState<string>(draft.category ?? "ai");
  const [amount, setAmount] = useState(
    draft.amountCents ? (draft.amountCents / 100).toFixed(2) : "",
  );
  const [currency, setCurrency] = useState<string>(draft.currency ?? "EUR");
  const [every, setEvery] = useState<string>(draft.every ?? "month");
  const [from, setFrom] = useState(draft.from);
  const [until, setUntil] = useState(draft.until ?? "");
  const [share, setShare] = useState(String(draft.share ?? 100));
  const [showsError, setShowsError] = useState(false);

  const parsed = costInputSchema.safeParse({
    name,
    category,
    amountCents: Math.round(toNumber(amount) * 100),
    currency,
    every,
    from,
    until: every !== "once" && until ? until : undefined,
    share: share.trim() ? Number(share) : NaN,
  });
  const field = parsed.success ? null : parsed.error.issues[0].path[0];
  const error =
    field === undefined
      ? "The last month cannot be before the first."
      : field === "name"
        ? "Enter a name."
        : field === "amountCents"
          ? "Enter what you pay, for example 228.60."
          : field === "share"
            ? "Enter a whole number from 0 to 100 for the work part."
            : field
              ? "Choose the months."
              : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{draft.id ? "Edit cost" : "Add a cost"}</DialogTitle>
          <DialogDescription>
            {draft.id
              ? "This also changes past months. When only the price has changed, set the last month here and add the new price as a new cost."
              : "Enter what really leaves your account: with VAT, unless you get the VAT back."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="cost-form"
          className="grid grid-cols-2 gap-3"
          onSubmit={(event) => {
            event.preventDefault();

            if (!parsed.success) {
              setShowsError(true);
            } else if (!isSaving) {
              onSave(parsed.data, draft.id ?? null);
            }
          }}
        >
          <div className="col-span-2">
            <Label htmlFor="cost-name">Name</Label>
            <Input
              id="cost-name"
              className="mt-1.5"
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="cost-amount">Amount</Label>
            <Input
              id="cost-amount"
              inputMode="decimal"
              className="mt-1.5"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="cost-currency">Currency</Label>
            <SelectNative
              id="cost-currency"
              className="mt-1.5"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {COST_CURRENCIES.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </SelectNative>
          </div>
          <div>
            <Label htmlFor="cost-every">Paid</Label>
            <SelectNative
              id="cost-every"
              className="mt-1.5"
              value={every}
              onChange={(event) => setEvery(event.target.value)}
            >
              <option value="month">Every month</option>
              <option value="year">Every year</option>
              <option value="once">Once</option>
            </SelectNative>
          </div>
          <div>
            <Label htmlFor="cost-category">Kind</Label>
            <SelectNative
              id="cost-category"
              className="mt-1.5"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {COST_CATEGORIES.map((key) => (
                <option key={key} value={key}>
                  {COST_CATEGORY_LABELS[key]}
                </option>
              ))}
            </SelectNative>
          </div>
          <div>
            <Label htmlFor="cost-from">
              {every === "once" ? "Month" : "First month"}
            </Label>
            <Input
              id="cost-from"
              type="month"
              className="mt-1.5"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          {every === "once" ? null : (
            <div>
              <Label htmlFor="cost-until">Last month, if it ended</Label>
              <Input
                id="cost-until"
                type="month"
                className="mt-1.5"
                value={until}
                onChange={(event) => setUntil(event.target.value)}
              />
            </div>
          )}
          <div className="col-span-2">
            <Label htmlFor="cost-share">Part for work, in %</Label>
            <Input
              id="cost-share"
              inputMode="numeric"
              className="mt-1.5"
              value={share}
              onChange={(event) => setShare(event.target.value)}
            />
            <p className="mt-1 text-[12.5px] text-ink-soft">
              Lower it when you also use it privately or for other projects. 0
              keeps it in the list without counting it.
            </p>
          </div>
          {showsError && error ? (
            <p className="col-span-2 text-[12.5px] text-bad">{error}</p>
          ) : null}
        </form>
        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" form="cost-form" disabled={isSaving}>
            {isSaving ? "Saving..." : "Save cost"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TaxDialog({
  percent,
  isSaving,
  onCancel,
  onSave,
}: {
  percent: number | null;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (percent: number | null) => void;
}) {
  const [text, setText] = useState(percent === null ? "" : String(percent));
  const value = text.trim() ? Number(text.replace(",", ".")) : null;
  const isValid = value === null || (value >= 0 && value <= 90);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Put aside for tax</DialogTitle>
          <DialogDescription>
            The part of what is left after costs that goes to tax and social
            contributions. It depends on your country and on your other income,
            so take the figure from your accountant.
          </DialogDescription>
        </DialogHeader>
        <form
          id="tax-form"
          onSubmit={(event) => {
            event.preventDefault();

            if (isValid && !isSaving) {
              onSave(value);
            }
          }}
        >
          <Label htmlFor="tax-percent">Percent</Label>
          <Input
            id="tax-percent"
            inputMode="decimal"
            className="mt-1.5"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {isValid ? null : (
            <p className="mt-1.5 text-[12.5px] text-bad">
              Enter a percentage from 0 to 90.
            </p>
          )}
        </form>
        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" form="tax-form" disabled={!isValid || isSaving}>
            {isSaving ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
