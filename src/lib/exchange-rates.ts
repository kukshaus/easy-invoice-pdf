import { parseEcbRates, type ExchangeRates } from "@/lib/costs";
import * as Sentry from "@sentry/nextjs";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

/** Kept in memory, so a failed download falls back to the last good rates. */
let latest: { rates: ExchangeRates; loadedAt: number } | null = null;

const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export async function getExchangeRates(): Promise<ExchangeRates | null> {
  if (latest && Date.now() - latest.loadedAt < MAX_AGE_MS) {
    return latest.rates;
  }

  try {
    const response = await fetch(ECB_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const rates = response.ok ? parseEcbRates(await response.text()) : null;

    if (!rates) {
      throw new Error(`ECB rates could not be read (${response.status})`);
    }

    latest = { rates, loadedAt: Date.now() };
  } catch (error) {
    Sentry.captureException(error);
  }

  return latest?.rates ?? null;
}
