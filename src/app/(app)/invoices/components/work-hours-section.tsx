"use client";

import {
  getWorkHoursAction,
  setWeeklyGoalAction,
  syncWorkEntriesAction,
} from "@/actions/work-hours-action";
import type { WorkHours } from "@/app/schema/work-hours";
import { Button } from "@/components/ui/button";
import { monthName } from "@/lib/timesheet-log";
import {
  addMonths,
  forecastMonths,
  monthsWithWork,
  weeklyRate,
  workMonth,
  workWeeks,
  type GoalStatus,
  type WorkMonth,
} from "@/lib/work-hours";
import {
  CalendarDays,
  ClipboardPaste,
  Gauge,
  Target,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { dayLabel, monthLabel } from "../format";
import { KpiCard, type Tone } from "./kpi-card";
import { MonthForecast } from "./month-forecast";
import { MonthGoalChart } from "./month-goal-chart";
import { EmptyCard } from "./page-header";
import { hoursLabel } from "./timesheet-table";
import { goalGap, WeekDetail, WeekEntries } from "./week-detail";
import { STATUS_LABEL, WeekGoalChart } from "./week-goal-chart";
import { GoalDialog, PasteHoursDialog } from "./work-hours-dialogs";

const TONE: Record<GoalStatus, Tone> = {
  below: "amber",
  within: "green",
  above: "accent",
};

const PACE: Record<GoalStatus, string> = {
  below: "Behind",
  within: "On track",
  above: "Ahead",
};

const average = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;

/** Worked hours from the Google Sheet against the weekly goal. */
export function WorkHoursSection({ today }: { today: string }) {
  const [data, setData] = useState<WorkHours | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"goal" | "paste" | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [chosenWeek, setChosenWeek] = useState<string | null>(null);
  const [chosenMonth, setChosenMonth] = useState(today.slice(0, 7));

  useEffect(() => {
    const load = async () => {
      const result = await getWorkHoursAction();

      if (!result.ok || !result.data) {
        setError(result.error ?? "Could not load your hours.");

        return;
      }

      setData(result.data);
    };

    void load();
  }, []);

  const weeks = useMemo(
    () => (data ? workWeeks(data, today) : []),
    [data, today],
  );

  if (error) {
    return (
      <p className="mt-5 rounded-[14px] border border-bad/30 bg-bad-tint p-4 text-[13.5px] text-bad">
        {error}
      </p>
    );
  }

  if (!data) {
    return null;
  }

  const save = async (
    request: ReturnType<typeof setWeeklyGoalAction>,
    message: string,
  ) => {
    setIsSaving(true);

    try {
      const result = await request;

      if (!result.ok || !result.data) {
        toast.error(result.error ?? "Could not save");

        return;
      }

      setData(result.data);
      setDialog(null);
      toast.success(message);
    } finally {
      setIsSaving(false);
    }
  };

  const current = weeks[weeks.length - 1];
  const week = weeks.find(({ monday }) => monday === chosenWeek) ?? current;
  const finished = weeks.filter(({ isCurrent }) => !isCurrent);
  const thisMonth = workMonth(data, today.slice(0, 7), today);
  const months = monthsWithWork(data, today);
  const forecast = forecastMonths(data, today);
  // The forecast knows the usual week; the plain pace is only a fallback
  const withForecast = (item: WorkMonth): WorkMonth => ({
    ...item,
    projected:
      forecast?.months.find(({ month }) => month === item.month)?.hours ??
      item.projected,
  });
  const monthBefore = addMonths(chosenMonth, -1);
  const lastDay = data.entries[data.entries.length - 1]?.date;

  return (
    <section aria-labelledby="work-hours-title" className="mt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <h2
            id="work-hours-title"
            className="text-[18px] font-bold tracking-[-0.02em] text-ink"
          >
            Hours against goal
          </h2>
          <p className="text-[12.5px] text-ink-soft">
            {lastDay
              ? `From the Google Sheet, with entries up to ${dayLabel(lastDay)}`
              : "From the Google Sheet"}
            {data.syncedAt
              ? ` · updated ${new Date(data.syncedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`
              : ""}
          </p>
        </div>
        <Button
          _variant="outline"
          className="h-10 rounded-[12px]"
          onClick={() => setDialog("goal")}
        >
          <Target className="mr-2 h-4 w-4" />
          Goal {thisMonth.goal.min}–{thisMonth.goal.max} h
        </Button>
        <Button
          _variant="outline"
          className="h-10 rounded-[12px]"
          onClick={() => setDialog("paste")}
        >
          <ClipboardPaste className="mr-2 h-4 w-4" />
          Update hours
        </Button>
      </div>

      {data.skipped?.length ? (
        <p className="mt-4 rounded-[14px] border border-warn-line bg-warn-tint p-4 text-[13px] text-warn">
          Not counted, because the start or finish time is missing or wrong in
          the sheet: {data.skipped.join(" · ")}
        </p>
      ) : null}

      {data.entries.length === 0 ? (
        <EmptyCard
          title="No hours yet"
          text="Copy the rows of your working-hours sheet and paste them with Update hours."
        />
      ) : (
        <>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              icon={CalendarDays}
              tone={TONE[current.status]}
              label="This week"
              value={`${hoursLabel(current.hours)} h`}
              rows={[
                {
                  label: `Goal ${current.goal.min}–${current.goal.max} h`,
                  value: STATUS_LABEL[current.status],
                },
                { label: "Difference", value: goalGap(current) },
              ]}
            />
            <KpiCard
              icon={Gauge}
              tone={TONE[thisMonth.status]}
              label={monthName(thisMonth.month)}
              value={`${hoursLabel(thisMonth.hours)} h`}
              rows={[
                {
                  label: "Goal by today",
                  value: `${Math.round(thisMonth.expected.min)}–${Math.round(thisMonth.expected.max)} h`,
                },
                { label: "Pace", value: PACE[thisMonth.status] },
              ]}
            />
            <KpiCard
              icon={TrendingUp}
              tone="teal"
              label="Expected at month end"
              value={`${Math.round(withForecast(thisMonth).projected)} h`}
              rows={[
                {
                  label: "Goal for the month",
                  value: `${Math.round(thisMonth.target.min)}–${Math.round(thisMonth.target.max)} h`,
                },
                {
                  label: "Days left",
                  value: String(thisMonth.days - thisMonth.elapsedDays),
                },
              ]}
            />
            <KpiCard
              icon={Target}
              tone="grey"
              label="Average week"
              value={`${hoursLabel(Math.round(average(finished.map(({ hours }) => hours)) * 10) / 10)} h`}
              rows={[
                {
                  label: "Finished weeks",
                  value: String(finished.length),
                },
                {
                  label: "Below · in · above goal",
                  value: (["below", "within", "above"] as const)
                    .map(
                      (status) =>
                        finished.filter((item) => item.status === status)
                          .length,
                    )
                    .join(" · "),
                },
              ]}
            />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <WeekGoalChart
                weeks={weeks}
                selected={week.monday}
                onSelect={setChosenWeek}
              />
            </div>
            <WeekDetail week={week} />
          </div>
          <WeekEntries week={week} />

          <div className="mt-4 grid gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <MonthGoalChart
                data={withForecast(workMonth(data, chosenMonth, today))}
                previous={
                  months.includes(monthBefore)
                    ? workMonth(data, monthBefore, today)
                    : null
                }
                months={months}
                onSelect={setChosenMonth}
              />
            </div>
            <section className="card p-5" data-section="months">
              <h2 className="text-[16px] font-semibold text-ink">Months</h2>
              <table className="mt-3 w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-ink-soft">
                    <th className="pb-2 font-medium">Month</th>
                    <th className="pb-2 text-right font-medium">Hours</th>
                    <th className="pb-2 text-right font-medium">Per week</th>
                    <th className="pb-2 text-right font-medium">Change</th>
                    <th className="pb-2 text-right font-medium">Goal</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((month) => {
                    const item = workMonth(data, month, today);
                    const rate = weeklyRate(data, month, today);
                    const rateBefore = months.includes(addMonths(month, -1))
                      ? weeklyRate(data, addMonths(month, -1), today)
                      : null;
                    const change =
                      rate !== null && rateBefore !== null
                        ? Math.round((rate - rateBefore) * 10) / 10
                        : null;

                    return (
                      <tr key={month} className="border-t border-line-soft">
                        <td className="py-2 font-semibold text-ink">
                          {monthLabel(month)} {month.slice(0, 4)}
                        </td>
                        <td className="tabular py-2 text-right text-ink">
                          {hoursLabel(item.hours)}
                        </td>
                        <td className="tabular py-2 text-right text-ink">
                          {rate === null ? "—" : rate.toFixed(1)}
                        </td>
                        <td className="tabular py-2 text-right text-ink">
                          {change === null
                            ? "—"
                            : `${change > 0 ? "+" : change < 0 ? "−" : "±"}${Math.abs(change).toFixed(1)}`}
                        </td>
                        <td className="tabular py-2 text-right text-ink-soft">
                          {item.goal.min}–{item.goal.max}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-[12px] text-ink-soft">
                Change is in hours per week against the month before, so a
                running month compares fairly.
              </p>
            </section>
          </div>

          {forecast ? (
            <MonthForecast
              past={months
                .filter((month) => month < forecast.months[0].month)
                .slice(0, 5)
                .reverse()
                .map((month) => workMonth(data, month, today))}
              forecast={forecast}
            />
          ) : null}
        </>
      )}

      {dialog === "goal" ? (
        <GoalDialog
          month={today.slice(0, 7)}
          goals={data.goals}
          isSaving={isSaving}
          onCancel={() => setDialog(null)}
          onSave={(month, goal) =>
            void save(
              setWeeklyGoalAction({ month, goal }),
              `Goal from ${monthName(month)}: ${goal.min}–${goal.max} h a week`,
            )
          }
        />
      ) : null}
      {dialog === "paste" ? (
        <PasteHoursDialog
          stored={data.entries}
          isSaving={isSaving}
          onCancel={() => setDialog(null)}
          onSave={(entries) =>
            void save(syncWorkEntriesAction(entries), "Hours updated")
          }
        />
      ) : null}
    </section>
  );
}
