import { describe, expect, it } from "vitest";
import { fromEcb, isCheckOverdue, usdToEurCents } from "../fx";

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

describe("isCheckOverdue", () => {
  const rate = fromEcb(
    { day: "2026-12-22", perEuro: { EUR: 1, USD: 1.25 } },
    fetchedAt,
  )!;

  it("allows one missed hourly check, not more", () => {
    expect(isCheckOverdue(rate, Date.parse("2026-12-23T12:00:00.000Z"))).toBe(
      false,
    );
    expect(isCheckOverdue(rate, Date.parse("2026-12-23T12:00:01.000Z"))).toBe(
      true,
    );
  });
});
