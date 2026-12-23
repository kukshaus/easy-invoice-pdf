import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveCost } from "../costs-store";
import { appendFxRate, readFxRates } from "../fx-rate-store";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const KEY = "inv_0123456789abcdef0123456789abcdef";
const rate = (fetchedAt: string) => ({
  provider: "ecb" as const,
  eurPerUsd: 0.8,
  asOf: "2026-12-22",
  fetchedAt,
});

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "fx-store-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe("fx rate store", () => {
  it("writes into data/invoices of the working directory, as in the container", async () => {
    // Production sets no folder: /app is the working directory and
    // /app/data/invoices is the mounted volume
    vi.stubEnv("INVOICE_DATA_DIR", undefined);
    vi.spyOn(process, "cwd").mockReturnValue(dir);

    await appendFxRate(rate("2026-12-23T10:00:00.000Z"));

    expect(await readdir(path.join(dir, "data", "invoices"))).toEqual([
      "fx-usd-eur.json",
    ]);
  });

  it("sits next to the other stored files and leaves them as they are", async () => {
    vi.stubEnv("INVOICE_DATA_DIR", dir);

    const invoices = path.join(dir, `${KEY}.json`);

    await mkdir(dir, { recursive: true });
    await writeFile(invoices, '{"made-up":"invoice file"}');
    await saveCost(
      KEY,
      {
        name: "Software",
        category: "ai",
        amountCents: 20_000,
        currency: "EUR",
        every: "month",
        from: "2026-10",
        share: 100,
      },
      null,
    );

    const costs = await readFile(path.join(dir, `${KEY}.costs.json`), "utf8");

    await appendFxRate(rate("2026-12-23T10:00:00.000Z"));
    await appendFxRate(rate("2026-12-23T11:00:00.000Z"));

    expect((await readdir(dir)).sort()).toEqual([
      "fx-usd-eur.json",
      `${KEY}.costs.json`,
      `${KEY}.json`,
    ]);
    expect(await readFile(invoices, "utf8")).toBe('{"made-up":"invoice file"}');
    expect(await readFile(path.join(dir, `${KEY}.costs.json`), "utf8")).toBe(
      costs,
    );
    expect(
      (await readFxRates()).rates.map(({ fetchedAt }) => fetchedAt),
    ).toEqual(["2026-12-23T10:00:00.000Z", "2026-12-23T11:00:00.000Z"]);
  });

  it("keeps simultaneous downloads in order and loses none", async () => {
    vi.stubEnv("INVOICE_DATA_DIR", dir);

    await Promise.all(
      [0, 1, 2, 3, 4].map((hour) =>
        appendFxRate(rate(`2026-12-23T1${hour}:00:00.000Z`)),
      ),
    );

    expect((await readFxRates()).rates).toHaveLength(5);
    // No half-written temporary file is left behind
    expect(await readdir(dir)).toEqual(["fx-usd-eur.json"]);
  });
});
