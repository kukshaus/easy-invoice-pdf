import { z } from "zod";

/** How many costs are kept per access key. */
export const MAX_COSTS_PER_KEY = 300;

export const COST_CATEGORIES = [
  "ai",
  "software",
  "hosting",
  "office",
  "phone",
  "hardware",
  "insurance",
  "accounting",
  "bank",
  "training",
  "reserve",
  "other",
] as const;

export type CostCategory = (typeof COST_CATEGORIES)[number];

export const COST_CATEGORY_LABELS: Record<CostCategory, string> = {
  ai: "AI tools",
  software: "Software",
  hosting: "Hosting and domains",
  office: "Office and coworking",
  phone: "Phone and internet",
  hardware: "Hardware",
  insurance: "Insurance",
  accounting: "Accounting and legal",
  bank: "Bank and currency fees",
  training: "Training",
  reserve: "Reserve",
  other: "Other",
};

export const COST_CYCLES = ["month", "year", "once"] as const;

export type CostCycle = (typeof COST_CYCLES)[number];

/** Currencies a cost can be entered in; each has a daily ECB rate. */
export const COST_CURRENCIES = [
  "EUR",
  "USD",
  "HUF",
  "GBP",
  "CHF",
  "PLN",
  "CZK",
  "THB",
  "SGD",
] as const;

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const costInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    category: z.enum(COST_CATEGORIES),
    /** What is paid per cycle, in cents of `currency`. */
    amountCents: z.number().int().positive().max(1_000_000_000),
    currency: z.enum(COST_CURRENCIES),
    every: z.enum(COST_CYCLES),
    /** First month it counts; the only one for a one-off cost. */
    from: month,
    /** Last month it counts; missing while it runs. */
    until: month.optional(),
    /** Part that is for work, in percent. 0 keeps it listed but not counted. */
    share: z.number().int().min(0).max(100),
  })
  .refine((cost) => !cost.until || cost.until >= cost.from, {
    message: "The last month cannot be before the first.",
  });

export const costSchema = z.intersection(
  costInputSchema,
  z.object({ id: z.string().uuid() }),
);

export const taxPercentSchema = z.number().min(0).max(90).nullable();

export const costBookSchema = z.object({
  costs: z.array(costSchema),
  /** Part of what is left to put aside for tax; null until it is set. */
  taxPercent: taxPercentSchema,
  /** Suggested categories the user does not need. */
  dismissed: z.array(z.enum(COST_CATEGORIES)),
});

export type CostInput = z.infer<typeof costInputSchema>;
export type Cost = z.infer<typeof costSchema>;
export type CostBook = z.infer<typeof costBookSchema>;

export const EMPTY_COST_BOOK: CostBook = {
  costs: [],
  taxPercent: null,
  dismissed: [],
};
