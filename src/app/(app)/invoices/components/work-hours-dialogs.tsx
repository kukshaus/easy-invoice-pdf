"use client";

import type { WeeklyGoal, WorkEntry, WorkHours } from "@/app/schema/work-hours";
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
import { Textarea } from "@/components/ui/textarea";
import { monthName } from "@/lib/timesheet-log";
import { entriesWindow, goalFor, parseSheetRows } from "@/lib/work-hours";
import { useMemo, useState } from "react";
import { dayLabel } from "../format";
import { hoursLabel } from "./timesheet-table";

/** Sets the weekly goal that starts in a month. */
export function GoalDialog({
  month: initialMonth,
  goals,
  isSaving,
  onCancel,
  onSave,
}: {
  month: string;
  goals: WorkHours["goals"];
  isSaving: boolean;
  onCancel: () => void;
  onSave: (month: string, goal: WeeklyGoal) => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [min, setMin] = useState(String(goalFor(goals, initialMonth).min));
  const [max, setMax] = useState(String(goalFor(goals, initialMonth).max));

  const goal = {
    min: Number(min.replace(",", ".")),
    max: Number(max.replace(",", ".")),
  };
  const isMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const error = !isMonth
    ? "Choose a month."
    : !min.trim() || !max.trim() || !(goal.min >= 0 && goal.max > 0)
      ? "Enter hours per week, for example 10 and 15."
      : goal.max > 168
        ? "A week has 168 hours."
        : goal.min > goal.max
          ? "The lower goal cannot be above the upper goal."
          : null;
  const nextChange = Object.keys(goals)
    .filter((key) => key > month)
    .sort()[0];

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Weekly goal</DialogTitle>
          <DialogDescription>
            {isMonth
              ? `Applies from ${monthName(month)} ${nextChange ? `until ${monthName(nextChange)}, which has its own goal` : "until you set another goal for a later month"}.`
              : "Choose the month the goal starts in."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="goal-form"
          className="grid grid-cols-2 gap-3"
          onSubmit={(event) => {
            event.preventDefault();

            if (!error && !isSaving) {
              onSave(month, goal);
            }
          }}
        >
          <div className="col-span-2">
            <Label htmlFor="goal-month">Month</Label>
            <Input
              id="goal-month"
              type="month"
              className="mt-1.5"
              value={month}
              onChange={(event) => {
                const next = event.target.value;

                setMonth(next);

                if (next) {
                  setMin(String(goalFor(goals, next).min));
                  setMax(String(goalFor(goals, next).max));
                }
              }}
            />
          </div>
          <div>
            <Label htmlFor="goal-min">From (h per week)</Label>
            <Input
              id="goal-min"
              inputMode="decimal"
              className="mt-1.5"
              value={min}
              onChange={(event) => setMin(event.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="goal-max">To (h per week)</Label>
            <Input
              id="goal-max"
              inputMode="decimal"
              className="mt-1.5"
              value={max}
              onChange={(event) => setMax(event.target.value)}
            />
          </div>
          {error ? (
            <p className="col-span-2 text-[12.5px] text-bad">{error}</p>
          ) : null}
        </form>
        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="goal-form"
            disabled={Boolean(error) || isSaving}
          >
            {isSaving ? "Saving..." : "Save goal"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Takes rows pasted from the Google Sheet and shows what they will change. */
export function PasteHoursDialog({
  stored,
  isSaving,
  onCancel,
  onSave,
}: {
  stored: WorkEntry[];
  isSaving: boolean;
  onCancel: () => void;
  onSave: (entries: WorkEntry[]) => void;
}) {
  const [text, setText] = useState("");
  const { entries, unreadable } = useMemo(() => parseSheetRows(text), [text]);
  const span = entries.length > 0 ? entriesWindow(entries) : null;
  const replaced = span
    ? stored.filter(({ date }) => date >= span.from && date <= span.to).length
    : 0;
  const total = entries.reduce((sum, entry) => sum + entry.hours, 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Update hours from the sheet</DialogTitle>
          <DialogDescription>
            In the Google Sheet, select all rows of the month from Date to
            Description, copy them, and paste them here.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Rows copied from the sheet"
          className="min-h-[180px] whitespace-pre font-mono text-[12px]"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {span ? (
          <p className="text-[13px] text-ink-muted">
            <strong className="text-ink">
              {entries.length} {entries.length === 1 ? "entry" : "entries"},{" "}
              {hoursLabel(total)} h
            </strong>{" "}
            from {dayLabel(span.from)} to {dayLabel(span.to)}.{" "}
            {replaced > 0
              ? `They replace the ${replaced} stored for those days.`
              : ""}
          </p>
        ) : text.trim() ? (
          <p className="text-[13px] text-bad">
            No rows with a date, a start and a finish time found.
          </p>
        ) : null}
        {unreadable.length > 0 ? (
          <p className="text-[13px] text-warn">
            Left out, no start and finish time: {unreadable.join(" · ")}
          </p>
        ) : null}
        <DialogFooter>
          <Button _variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            disabled={entries.length === 0 || isSaving}
            onClick={() => onSave(entries)}
          >
            {isSaving ? "Saving..." : "Update hours"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
