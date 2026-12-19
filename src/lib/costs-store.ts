import {
  costBookSchema,
  EMPTY_COST_BOOK,
  MAX_COSTS_PER_KEY,
  type CostBook,
  type CostCategory,
  type CostInput,
} from "@/app/schema/costs";
import { isValidAccessKey } from "@/lib/invoice-access-key";
import * as Sentry from "@sentry/nextjs";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** Costs of one access key, next to its invoices: `<key>.costs.json`. */
function fileFor(accessKey: string) {
  // The key becomes a filename, so it is checked here and not left to callers
  if (!isValidAccessKey(accessKey)) {
    throw new Error("Invalid access key");
  }

  const dir =
    process.env.INVOICE_DATA_DIR ??
    path.join(process.cwd(), "data", "invoices");

  return path.join(dir, `${accessKey}.costs.json`);
}

export class CostError extends Error {}

export async function readCosts(accessKey: string): Promise<CostBook> {
  let raw: string;

  try {
    raw = await readFile(fileFor(accessKey), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return EMPTY_COST_BOOK;
    }

    throw error;
  }

  const parsed = costBookSchema.safeParse(JSON.parse(raw));

  if (!parsed.success) {
    Sentry.captureException(parsed.error);

    // Refuse to continue: writing from an empty start would erase the costs
    throw new Error("The costs on the server could not be read.");
  }

  return parsed.data;
}

/** Serializes read-modify-write per access key within this process. */
const writeQueues = new Map<string, Promise<unknown>>();

function update(accessKey: string, change: (current: CostBook) => CostBook) {
  const task = async () => {
    const next = change(await readCosts(accessKey));
    const target = fileFor(accessKey);
    const temporary = `${target}.${randomUUID()}.tmp`;

    // Written aside and renamed, so a crash cannot leave half a file
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(temporary, JSON.stringify(next), "utf8");
    await rename(temporary, target);

    return next;
  };
  const previous = writeQueues.get(accessKey) ?? Promise.resolve();
  const result = previous.then(task, task);

  writeQueues.set(
    accessKey,
    result.catch(() => undefined),
  );

  return result;
}

/** Adds a cost, or replaces the one with `id`. */
export function saveCost(
  accessKey: string,
  input: CostInput,
  id: string | null,
) {
  return update(accessKey, (current) => {
    if (id) {
      if (!current.costs.some((cost) => cost.id === id)) {
        throw new CostError("That cost no longer exists.");
      }

      return {
        ...current,
        costs: current.costs.map((cost) =>
          cost.id === id ? { ...input, id } : cost,
        ),
      };
    }

    if (current.costs.length >= MAX_COSTS_PER_KEY) {
      throw new CostError(`Only ${MAX_COSTS_PER_KEY} costs can be kept.`);
    }

    return {
      ...current,
      costs: [...current.costs, { ...input, id: randomUUID() }],
    };
  });
}

export function removeCost(accessKey: string, id: string) {
  return update(accessKey, (current) => ({
    ...current,
    costs: current.costs.filter((cost) => cost.id !== id),
  }));
}

export function setTaxPercent(accessKey: string, taxPercent: number | null) {
  return update(accessKey, (current) => ({ ...current, taxPercent }));
}

export function dismissCategory(accessKey: string, category: CostCategory) {
  return update(accessKey, (current) => ({
    ...current,
    dismissed: [...new Set([...current.dismissed, category])],
  }));
}
