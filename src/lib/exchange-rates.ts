import type { FxRate } from "@/app/schema/fx-rates";
import { parseEcbRates, type ExchangeRates } from "@/lib/costs";
import { fromEcb } from "@/lib/fx";
import { appendFxRate, readLatestFxRate } from "@/lib/fx-rate-store";
import * as Sentry from "@sentry/nextjs";

const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

const HOUR_MS = 60 * 60 * 1000;
/** After a failed download a page does not wait for another one this long. */
const RETRY_MS = 5 * 60 * 1000;

/** Kept in memory, so a failed download falls back to the last good rates. */
let latest: { rates: ExchangeRates; loadedAt: number } | null = null;
let latestUsdEur: FxRate | null = null;
let lastAttemptAt = 0;
let running: Promise<void> | null = null;

/**
 * The only request that leaves for the rates: a fixed address, no cookies, no
 * referrer, no headers and no body. Nothing about invoices, clients or the
 * bank is part of it.
 */
async function download(url: string) {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`${new URL(url).host} answered ${response.status}`);
  }

  return response.text();
}

/** Never throws: a failure leaves the last good rates in place. */
async function refresh() {
  lastAttemptAt = Date.now();

  try {
    const fetchedAt = new Date().toISOString();
    const rates = parseEcbRates(await download(ECB_URL));

    if (!rates) {
      throw new Error("ECB rates could not be read");
    }

    latest = { rates, loadedAt: Date.now() };

    const usdEur = fromEcb(rates, fetchedAt);

    if (usdEur) {
      latestUsdEur = usdEur;
      await appendFxRate(usdEur);
    }
  } catch (error) {
    Sentry.captureException(error);
  }
}

/** Downloads now, whatever the age of the last rates. One download at a time. */
export function refreshExchangeRates() {
  running ??= refresh().finally(() => {
    running = null;
  });

  return running;
}

/** The last stored USD to EUR rate; survives a restart, unlike the memory. */
async function storedUsdEur() {
  try {
    return (await readLatestFxRate()) ?? latestUsdEur;
  } catch {
    return latestUsdEur;
  }
}

export async function getExchangeRates(): Promise<ExchangeRates | null> {
  const now = Date.now();

  if (running) {
    await running;
  } else if (
    (!latest || now - latest.loadedAt >= HOUR_MS) &&
    now - lastAttemptAt >= RETRY_MS
  ) {
    await refreshExchangeRates();
  }

  if (latest) {
    return latest.rates;
  }

  // Started while the ECB was unreachable: dollars and euros from the history
  const stored = await storedUsdEur();

  return stored
    ? { day: stored.asOf, perEuro: { EUR: 1, USD: 1 / stored.eurPerUsd } }
    : null;
}

/** The last stored USD to EUR rate; null when none was ever downloaded. */
export async function getUsdEurRate(): Promise<FxRate | null> {
  await getExchangeRates();

  return storedUsdEur();
}

/** Asks for the rates every hour for as long as the server runs. */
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
