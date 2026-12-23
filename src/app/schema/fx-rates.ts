import { z } from "zod";

/** One USD to EUR rate as it was downloaded. Never changed afterwards. */
export const fxRateSchema = z
  .object({
    provider: z.literal("ecb"),
    /** Euros for one US dollar. */
    eurPerUsd: z.number().positive(),
    /** The day the provider says the rate is from; not the day of the download. */
    asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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
