import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");

    // Not while building: the build must not download or write anything
    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { startHourlyExchangeRates } = await import("./lib/exchange-rates");

      startHourlyExchangeRates();
    }
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
