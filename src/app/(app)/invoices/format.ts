import type { FxRate } from "@/app/schema/fx-rates";
import { usdToEurCents } from "@/lib/fx";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "$1,265.06". Falls back to the plain number for an unknown currency code. */
export function money(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/**
 * "≈ €1,265.06": a dollar amount at the stored market rate. Null when the
 * figures are not in dollars or no rate is stored, so nothing is shown rather
 * than a wrong amount. Always an estimate, never what the bank credited.
 */
export function eurEstimate(
  cents: number,
  currency: string,
  rate: FxRate | null,
) {
  return currency === "USD" && rate
    ? `≈ ${money(usdToEurCents(cents, rate), "EUR")}`
    : null;
}

/** "$1.3k" for chart labels and donut centres. */
export function shortMoney(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(cents / 100);
  } catch {
    return `${Math.round(cents / 100)} ${currency}`;
  }
}

/** "3 Dec 2026"; the raw text when it is not a YYYY-MM-DD day. */
export function dayLabel(isoDay: string, { year = true } = {}) {
  if (!DAY.test(isoDay)) {
    return isoDay || "—";
  }

  const [y, m, d] = isoDay.split("-").map(Number);

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "Dec" from "2026-12". */
export function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);

  return new Intl.DateTimeFormat("en-GB", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Today as YYYY-MM-DD in the viewer's own timezone. */
export function localToday() {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
