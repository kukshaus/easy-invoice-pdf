import type { FxRate } from "@/app/schema/fx-rates";
import type { ExchangeRates } from "@/lib/costs";

/**
 * USD to EUR for the estimate of what arrives in euros, with no React and no
 * I/O. The server asks for the rate every hour, but the European Central Bank
 * publishes a new one only once per working day.
 */
export const FX_SOURCE = {
  name: "European Central Bank reference rate",
  publishes: "once per working day, around 16:00 CET",
};

const sixDecimals = (value: number) => Math.round(value * 1e6) / 1e6;

/** The daily ECB file quotes dollars per euro; null when it has no dollar. */
export function fromEcb(
  rates: ExchangeRates,
  fetchedAt: string,
): FxRate | null {
  const usdPerEur = rates.perEuro.USD;

  return usdPerEur > 0
    ? {
        provider: "ecb",
        eurPerUsd: sixDecimals(1 / usdPerEur),
        asOf: rates.day,
        fetchedAt,
      }
    : null;
}

/** An estimate at a market rate: no bank margin and no fees are taken off. */
export function usdToEurCents(usdCents: number, rate: FxRate) {
  return Math.round(usdCents * rate.eurPerUsd);
}

/** True when the hourly check has not succeeded for more than two hours. */
export function isCheckOverdue(rate: FxRate, now: number) {
  return now - Date.parse(rate.fetchedAt) > 2 * 60 * 60 * 1000;
}
