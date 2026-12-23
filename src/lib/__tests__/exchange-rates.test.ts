import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const ECB_XML = `<Cube><Cube time='2026-12-22'>
  <Cube currency='USD' rate='1.2500'/><Cube currency='HUF' rate='400.00'/>
</Cube></Cube>`;

let dir: string;
let fetchMock: ReturnType<typeof vi.fn>;

const answers = (bodies: Record<string, string | null>) =>
  vi.fn((url: string) => {
    const body = bodies[new URL(url).host];

    return Promise.resolve(
      body === null || body === undefined
        ? new Response("down", { status: 503 })
        : new Response(body),
    );
  });

const stored = async () =>
  JSON.parse(await readFile(path.join(dir, "fx-usd-eur.json"), "utf8")) as {
    rates: Record<string, unknown>[];
  };

/** A fresh copy each time: the module keeps the last rates in memory. */
const load = () => import("../exchange-rates");

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-23T10:00:00.000Z"));
  dir = await mkdtemp(path.join(os.tmpdir(), "fx-"));
  vi.stubEnv("INVOICE_DATA_DIR", dir);
  fetchMock = answers({ "www.ecb.europa.eu": ECB_XML });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

describe("exchange rates", () => {
  it("stores the ECB rate with its own day and the time of the download", async () => {
    const { getUsdEurRate } = await load();
    const rate = await getUsdEurRate();

    expect(rate).toEqual({
      provider: "ecb",
      eurPerUsd: 0.8,
      asOf: "2026-12-22",
      fetchedAt: "2026-12-23T10:00:00.000Z",
    });
    expect((await stored()).rates).toEqual([rate]);
  });

  it("sends nothing but a plain GET to a fixed address", async () => {
    const { getUsdEurRate } = await load();

    await getUsdEurRate();

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe(
      "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml",
    );
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe("omit");
    expect(init.referrerPolicy).toBe("no-referrer");
    expect(init.headers).toBeUndefined();
  });

  it("asks again only after an hour and keeps every stored rate", async () => {
    const { getUsdEurRate } = await load();

    await getUsdEurRate();
    vi.setSystemTime(new Date("2026-12-23T10:59:00.000Z"));
    await getUsdEurRate();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-12-23T11:00:00.000Z"));
    await getUsdEurRate();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      (await stored()).rates.map(({ fetchedAt, asOf }) => [fetchedAt, asOf]),
    ).toEqual([
      ["2026-12-23T10:00:00.000Z", "2026-12-22"],
      ["2026-12-23T11:00:00.000Z", "2026-12-22"],
    ]);
  });

  it("waits five minutes after a failure before a page tries again", async () => {
    fetchMock = answers({ "www.ecb.europa.eu": null });
    vi.stubGlobal("fetch", fetchMock);

    const { getUsdEurRate } = await load();

    expect(await getUsdEurRate()).toBeNull();
    vi.setSystemTime(new Date("2026-12-23T10:04:59.000Z"));
    expect(await getUsdEurRate()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock = answers({ "www.ecb.europa.eu": ECB_XML });
    vi.stubGlobal("fetch", fetchMock);
    vi.setSystemTime(new Date("2026-12-23T10:05:00.000Z"));
    expect((await getUsdEurRate())?.asOf).toBe("2026-12-22");
  });

  it("survives a provider that hangs or answers rubbish", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.reject(new DOMException("timed out", "TimeoutError")),
      ),
    );

    const first = await load();

    expect(await first.getUsdEurRate()).toBeNull();
    expect(await first.getExchangeRates()).toBeNull();

    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      answers({ "www.ecb.europa.eu": "<html>Sorry</html>" }),
    );

    const second = await load();

    expect(await second.getUsdEurRate()).toBeNull();
    await expect(stored()).rejects.toThrow();
  });

  it("keeps the stored rates when the server starts again", async () => {
    const before = await load();

    await before.getUsdEurRate();

    // A new process: nothing in memory, the provider is down
    vi.resetModules();
    vi.setSystemTime(new Date("2026-12-23T13:00:00.000Z"));
    vi.stubGlobal("fetch", answers({ "www.ecb.europa.eu": null }));

    const after = await load();

    expect(await after.getUsdEurRate()).toEqual({
      provider: "ecb",
      eurPerUsd: 0.8,
      asOf: "2026-12-22",
      fetchedAt: "2026-12-23T10:00:00.000Z",
    });
    expect((await stored()).rates).toHaveLength(1);
    // Costs in dollars and euros still convert; other currencies wait
    expect(await after.getExchangeRates()).toEqual({
      day: "2026-12-22",
      perEuro: { EUR: 1, USD: 1.25 },
    });
  });

  it("shows the last stored rate, with its old times, when nothing answers", async () => {
    const old = {
      provider: "ecb",
      eurPerUsd: 0.81,
      asOf: "2026-12-18",
      fetchedAt: "2026-12-19T08:00:00.000Z",
    };

    await writeFile(
      path.join(dir, "fx-usd-eur.json"),
      JSON.stringify({ rates: [old] }),
    );
    fetchMock = answers({ "www.ecb.europa.eu": null });
    vi.stubGlobal("fetch", fetchMock);

    const { getUsdEurRate } = await load();

    expect(await getUsdEurRate()).toEqual(old);
    expect((await stored()).rates).toEqual([old]);
  });

  it("does not overwrite a stored file it cannot read", async () => {
    const file = path.join(dir, "fx-usd-eur.json");

    await writeFile(file, JSON.stringify({ rates: [{ broken: true }] }));

    const { getUsdEurRate } = await load();

    expect((await getUsdEurRate())?.provider).toBe("ecb");
    expect(await readFile(file, "utf8")).toBe(
      JSON.stringify({ rates: [{ broken: true }] }),
    );
  });
});
