import type { FxProviderId, FxRate } from "@/app/schema/fx-rates";
import type { ExchangeRates } from "@/lib/costs";
import { z } from "zod";

/**
 * USD to EUR for the estimate of what arrives in euros, with no React and no
 * I/O. The server asks for a rate every hour; how often a provider publishes a
 * new one is a different matter and is stated here per provider.
 */
export const FX_PROVIDERS: Record<
  FxProviderId,
  { name: string; publishes: string; isIntraday: boolean }
> = {
  ecb: {
    name: "European Central Bank reference rate",
    publishes: "once per working day, around 16:00 CET",
    isIntraday: false,
  },
  openexchangerates: {
    name: "Open Exchange Rates",
    publishes: "every hour",
    isIntraday: true,
  },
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

const openExchangeRatesSchema = z.object({
  /** Seconds since 1970: when the provider published these rates. */
  timestamp: z.number().int().positive(),
  base: z.literal("USD"),
  rates: z.object({ EUR: z.number().positive() }),
});

/** Reads `latest.json` of Open Exchange Rates; null when it is unusable. */
export function parseOpenExchangeRates(
  body: unknown,
  fetchedAt: string,
): FxRate | null {
  const parsed = openExchangeRatesSchema.safeParse(body);

  return parsed.success
    ? {
        provider: "openexchangerates",
        eurPerUsd: sixDecimals(parsed.data.rates.EUR),
        asOf: new Date(parsed.data.timestamp * 1000).toISOString(),
        fetchedAt,
      }
    : null;
}

/** An estimate at a market rate: no bank margin and no fees are taken off. */
export function usdToEurCents(usdCents: number, rate: FxRate) {
  return Math.round(usdCents * rate.eurPerUsd);
}
