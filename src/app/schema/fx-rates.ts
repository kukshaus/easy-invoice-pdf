import { z } from "zod";

export const FX_PROVIDER_IDS = ["ecb", "openexchangerates"] as const;

export type FxProviderId = (typeof FX_PROVIDER_IDS)[number];

/** One USD to EUR rate as it was downloaded. Never changed afterwards. */
export const fxRateSchema = z
  .object({
    provider: z.enum(FX_PROVIDER_IDS),
    /** Euros for one US dollar. */
    eurPerUsd: z.number().positive(),
    /**
     * What the provider says the rate is from: a day (YYYY-MM-DD) when it only
     * names the day, otherwise a full time. Not the time of the download.
     */
    asOf: z.union([
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      z.string().datetime(),
    ]),
    /** When this server downloaded it. */
    fetchedAt: z.string().datetime(),
  })
  .strict();

export type FxRate = z.infer<typeof fxRateSchema>;

/** A year of hourly downloads; older ones are dropped. */
export const MAX_STORED_FX_RATES = 24 * 366;

export const fxRateBookSchema = z
  .object({ rates: z.array(fxRateSchema) })
  .strict();

export type FxRateBook = z.infer<typeof fxRateBookSchema>;
