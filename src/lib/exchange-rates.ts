import type { FxRate } from "@/app/schema/fx-rates";
import { parseEcbRates, type ExchangeRates } from "@/lib/costs";
import { fromEcb, parseOpenExchangeRates } from "@/lib/fx";
import { appendFxRate, readLatestFxRate } from "@/lib/fx-rate-store";
import * as Sentry from "@sentry/nextjs";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const OPEN_EXCHANGE_RATES_URL = "https://openexchangerates.org/api/latest.json";

const HOUR_MS = 60 * 60 * 1000;

/** Kept in memory, so a failed download falls back to the last good rates. */
let latest: { rates: ExchangeRates; loadedAt: number } | null = null;
let latestUsdEur: FxRate | null = null;
let running: Promise<void> | null = null;

/**
 * The only request that leaves for a rate provider: a fixed address, no
 * cookies, no referrer and no body. Nothing about invoices, clients or the bank
 * is part of it; the one optional header is the provider's own app id.
 */
async function download(url: string, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers,
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }

  return response.text();
}

async function refresh() {
  const fetchedAt = new Date().toISOString();
  let ecb: ExchangeRates | null = null;
  let usdEur: FxRate | null = null;

  try {
    ecb = parseEcbRates(await download(ECB_URL));

    if (!ecb) {
      throw new Error("ECB rates could not be read");
    }

    latest = { rates: ecb, loadedAt: Date.now() };
  } catch (error) {
    Sentry.captureException(error);
  }

  // Publishes every hour, where the ECB has one rate per working day
  const appId = process.env.OPEN_EXCHANGE_RATES_APP_ID;

  if (appId) {
    try {
      usdEur = parseOpenExchangeRates(
        JSON.parse(
          await download(OPEN_EXCHANGE_RATES_URL, {
            Authorization: `Token ${appId}`,
          }),
        ),
        fetchedAt,
      );

      if (!usdEur) {
        throw new Error("Open Exchange Rates could not be read");
      }
    } catch (error) {
      Sentry.captureException(error);
    }
  }

  usdEur ??= ecb ? fromEcb(ecb, fetchedAt) : null;

  if (usdEur) {
    latestUsdEur = usdEur;

    try {
      await appendFxRate(usdEur);
    } catch (error) {
      Sentry.captureException(error);
    }
  }
}

/** Downloads now, whatever the age of the last rates. One download at a time. */
export function refreshExchangeRates() {
  running ??= refresh().finally(() => {
    running = null;
  });

  return running;
}

export async function getExchangeRates(): Promise<ExchangeRates | null> {
  if (!latest || Date.now() - latest.loadedAt >= HOUR_MS) {
    await refreshExchangeRates();
  }

  return latest?.rates ?? null;
}

/** The last stored USD to EUR rate; null when none was ever downloaded. */
export async function getUsdEurRate(): Promise<FxRate | null> {
  await getExchangeRates();

  try {
    return (await readLatestFxRate()) ?? latestUsdEur;
  } catch {
    return latestUsdEur;
  }
}

/** Asks for a rate every hour for as long as the server runs. */
export function startHourlyExchangeRates() {
  const state = globalThis as { exchangeRateTimer?: NodeJS.Timeout };

  if (state.exchangeRateTimer) {
    return;
  }

  void refreshExchangeRates();
  state.exchangeRateTimer = setInterval(
    () => void refreshExchangeRates(),
    HOUR_MS,
  );
  // Does not keep a finished process alive
  state.exchangeRateTimer.unref();
}
