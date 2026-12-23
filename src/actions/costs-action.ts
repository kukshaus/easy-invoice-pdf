"use server";

import {
  COST_CATEGORIES,
  costInputSchema,
  EMPTY_COST_BOOK,
  taxPercentSchema,
  type CostBook,
} from "@/app/schema/costs";
import type { FxRate } from "@/app/schema/fx-rates";
import type { ExchangeRates } from "@/lib/costs";
import {
  CostError,
  dismissCategory,
  readCosts,
  removeCost,
  saveCost,
  setTaxPercent,
} from "@/lib/costs-store";
import { getExchangeRates, getUsdEurRate } from "@/lib/exchange-rates";
import { checkInMemoryRateLimit } from "@/lib/in-memory-rate-limit";
import {
  generateAccessKey,
  readAccessKey,
  writeAccessKey,
} from "@/lib/invoice-access-key";
import * as Sentry from "@sentry/nextjs";
import { headers } from "next/headers";
import { z } from "zod";

interface CostsResult {
  ok: boolean;
  data?: CostBook;
  error?: string;
}

function toErrorResult(error: unknown): CostsResult {
  if (error instanceof CostError) {
    return { ok: false, error: error.message };
  }

  console.error("Costs action failed:", error);
  Sentry.captureException(error);

  return { ok: false, error: "Could not reach your costs on the server." };
}

async function change(
  run: (accessKey: string) => Promise<CostBook>,
): Promise<CostsResult> {
  const ip =
    headers().get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";

  if (
    !checkInMemoryRateLimit({
      identifier: `costs:${ip}`,
      limit: 120,
      windowMs: 60 * 60 * 1000,
    }).success
  ) {
    return { ok: false, error: "Too many changes. Please try again later." };
  }

  // As with invoices, a key is only minted when something is actually stored
  const existingKey = readAccessKey();
  const accessKey = existingKey ?? generateAccessKey();

  try {
    const data = await run(accessKey);

    if (!existingKey) {
      writeAccessKey(accessKey);
    }

    return { ok: true, data };
  } catch (error) {
    return toErrorResult(error);
  }
}

export async function getCostsAction(): Promise<
  CostsResult & { rates: ExchangeRates | null; usdEur: FxRate | null }
> {
  const accessKey = readAccessKey();

  if (!accessKey) {
    return { ok: true, data: EMPTY_COST_BOOK, rates: null, usdEur: null };
  }

  try {
    const [data, rates, usdEur] = await Promise.all([
      readCosts(accessKey),
      getExchangeRates(),
      getUsdEurRate(),
    ]);

    return { ok: true, data, rates, usdEur };
  } catch (error) {
    return { ...toErrorResult(error), rates: null, usdEur: null };
  }
}

const saveInput = z.object({
  id: z.string().uuid().nullable(),
  cost: costInputSchema,
});

export async function saveCostAction(input: unknown): Promise<CostsResult> {
  const parsed = saveInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: "That cost could not be read." };
  }

  return change((key) => saveCost(key, parsed.data.cost, parsed.data.id));
}

export async function removeCostAction(id: unknown): Promise<CostsResult> {
  const parsed = z.string().uuid().safeParse(id);

  if (!parsed.success) {
    return { ok: false, error: "That cost could not be found." };
  }

  return change((key) => removeCost(key, parsed.data));
}

export async function setTaxPercentAction(
  percent: unknown,
): Promise<CostsResult> {
  const parsed = taxPercentSchema.safeParse(percent);

  if (!parsed.success) {
    return { ok: false, error: "Enter a percentage from 0 to 90." };
  }

  return change((key) => setTaxPercent(key, parsed.data));
}

export async function dismissCategoryAction(
  category: unknown,
): Promise<CostsResult> {
  const parsed = z.enum(COST_CATEGORIES).safeParse(category);

  if (!parsed.success) {
    return { ok: false, error: "That suggestion could not be found." };
  }

  return change((key) => dismissCategory(key, parsed.data));
}
