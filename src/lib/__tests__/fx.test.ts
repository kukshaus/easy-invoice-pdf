import { describe, expect, it } from "vitest";
import { fromEcb, parseOpenExchangeRates, usdToEurCents } from "../fx";

const fetchedAt = "2026-12-23T10:00:00.000Z";

describe("fromEcb", () => {
  it("turns dollars per euro into euros per dollar and keeps the rate day", () => {
    expect(
      fromEcb({ day: "2026-12-22", perEuro: { EUR: 1, USD: 1.25 } }, fetchedAt),
    ).toEqual({
      provider: "ecb",
      eurPerUsd: 0.8,
      asOf: "2026-12-22",
      fetchedAt,
    });
  });

  it("gives nothing without a dollar rate", () => {
    expect(fromEcb({ day: "2026-12-22", perEuro: { EUR: 1 } }, fetchedAt)).toBe(
      null,
    );
  });
});

describe("parseOpenExchangeRates", () => {
  it("keeps the provider's own time, not the time of the download", () => {
    expect(
      parseOpenExchangeRates(
        { timestamp: 1798017600, base: "USD", rates: { EUR: 0.9351234 } },
        fetchedAt,
      ),
    ).toEqual({
      provider: "openexchangerates",
      eurPerUsd: 0.935123,
      asOf: "2026-12-23T09:20:00.000Z",
      fetchedAt,
    });
  });

  it("refuses another base currency, a missing euro and an error answer", () => {
    expect(
      parseOpenExchangeRates(
        { timestamp: 1798017600, base: "GBP", rates: { EUR: 1.1 } },
        fetchedAt,
      ),
    ).toBeNull();
    expect(
      parseOpenExchangeRates(
        { timestamp: 1798017600, base: "USD", rates: { HUF: 380 } },
        fetchedAt,
      ),
    ).toBeNull();
    expect(
      parseOpenExchangeRates({ error: true, status: 401 }, fetchedAt),
    ).toBeNull();
  });
});

describe("usdToEurCents", () => {
  const rate = fromEcb(
    { day: "2026-12-22", perEuro: { EUR: 1, USD: 1.25 } },
    fetchedAt,
  )!;

  it("converts whole cents", () => {
    expect(usdToEurCents(100_000, rate)).toBe(80_000);
    expect(usdToEurCents(333, rate)).toBe(266);
  });

  it("keeps a loss negative and nothing at nothing", () => {
    expect(usdToEurCents(-50_000, rate)).toBe(-40_000);
    expect(usdToEurCents(0, rate)).toBe(0);
  });
});
