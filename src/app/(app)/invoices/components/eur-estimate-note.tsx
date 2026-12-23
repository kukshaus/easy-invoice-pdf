import type { FxRate } from "@/app/schema/fx-rates";
import { FX_SOURCE, isCheckOverdue } from "@/lib/fx";
import { dayLabel } from "../format";

/** "23 Dec 2026, 11:25 CET" in the viewer's own timezone. */
function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

/**
 * Where the euro figure on the "Left over" card comes from: the rate, who
 * published it and when, when it was last asked for, and why it is only an
 * estimate.
 */
export function EurEstimateNote({ rate }: { rate: FxRate | null }) {
  if (!rate) {
    return (
      <p
        data-section="eur-estimate-note"
        className="mt-4 rounded-[14px] border border-warn-line bg-warn-tint p-4 text-[13px] text-warn"
      >
        No USD to EUR rate could be loaded, so no estimate in euros is shown.
      </p>
    );
  }

  const isOverdue = isCheckOverdue(rate, Date.now());

  return (
    <div
      data-section="eur-estimate-note"
      className="mt-4 rounded-[14px] border border-line bg-white p-4 text-[12.5px] leading-5 text-ink-soft"
    >
      <p>
        <span className="mr-2 rounded-full bg-warn-tint px-2 py-0.5 font-semibold text-[#a8650c]">
          Estimate
        </span>
        <span className="tabular font-semibold text-ink">
          1 USD = {rate.eurPerUsd.toFixed(4)} EUR
        </span>{" "}
        · Source: {FX_SOURCE.name} · Rate from {dayLabel(rate.asOf)} · Last
        checked {timeLabel(rate.fetchedAt)}
      </p>
      {isOverdue ? (
        <p className="mt-1.5 font-semibold text-warn">
          The hourly check has not succeeded since then, so a newer rate may
          exist.
        </p>
      ) : null}
      <p className="mt-1.5">
        The rate is checked every hour. The source publishes a new one{" "}
        {FX_SOURCE.publishes}, so this is not an intraday rate and can be
        several days old after a weekend or holiday.
      </p>
      <p className="mt-1.5">
        The euro figures are what was earned and what is left over (earned minus
        costs) at this market rate. Neither is a confirmed bank credit: the rate
        and fees of your bank are not known here, so what arrives will differ.
        All other figures and the invoices stay in USD.
      </p>
    </div>
  );
}
