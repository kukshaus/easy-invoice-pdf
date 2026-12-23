import {
  fxRateBookSchema,
  MAX_STORED_FX_RATES,
  type FxRate,
  type FxRateBook,
} from "@/app/schema/fx-rates";
import * as Sentry from "@sentry/nextjs";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Every downloaded USD to EUR rate, oldest first, in one file next to the
 * invoices: `fx-usd-eur.json`. It belongs to no access key and holds nothing
 * about invoices. Rates are only ever added.
 */
function file() {
  const dir =
    process.env.INVOICE_DATA_DIR ??
    path.join(process.cwd(), "data", "invoices");

  return path.join(dir, "fx-usd-eur.json");
}

export async function readFxRates(): Promise<FxRateBook> {
  let raw: string;

  try {
    raw = await readFile(file(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { rates: [] };
    }

    throw error;
  }

  const parsed = fxRateBookSchema.safeParse(JSON.parse(raw));

  if (!parsed.success) {
    Sentry.captureException(parsed.error);

    // Refuse to continue: writing from an empty start would erase the history
    throw new Error("The stored exchange rates could not be read.");
  }

  return parsed.data;
}

export async function readLatestFxRate(): Promise<FxRate | null> {
  return (await readFxRates()).rates.at(-1) ?? null;
}

/** Serializes read-modify-write within this process. */
let queue: Promise<unknown> = Promise.resolve();

export function appendFxRate(rate: FxRate) {
  const task = async () => {
    const current = await readFxRates();
    const next: FxRateBook = {
      rates: [...current.rates, rate].slice(-MAX_STORED_FX_RATES),
    };
    const target = file();
    const temporary = `${target}.${randomUUID()}.tmp`;

    // Written aside and renamed, so a crash cannot leave half a file
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(temporary, JSON.stringify(next), "utf8");
    await rename(temporary, target);

    return next;
  };
  const result = queue.then(task, task);

  queue = result.catch(() => undefined);

  return result;
}
