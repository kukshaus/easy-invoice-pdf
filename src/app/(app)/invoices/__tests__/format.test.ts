import type { FxRate } from "@/app/schema/fx-rates";
import { isCheckOverdue } from "@/lib/fx";
import { describe, expect, it } from "vitest";
import { eurEstimate, money } from "../format";

const rate: FxRate = {
  provider: "ecb",
  eurPerUsd: 0.8,
  asOf: "2026-12-22",
  fetchedAt: "2026-12-23T10:00:00.000Z",
};

describe("eurEstimate", () => {
  it("marks the euro amount as approximate and leaves the dollars alone", () => {
    expect(money(500_000, "USD")).toBe("$5,000.00");
    expect(eurEstimate(500_000, "USD", rate)).toBe("≈ €4,000.00");
  });

  it("works for nothing earned and for a loss", () => {
    expect(eurEstimate(0, "USD", rate)).toBe("≈ €0.00");
    expect(eurEstimate(-21_380, "USD", rate)).toBe("≈ -€171.04");
  });

  it("shows nothing when no rate is stored", () => {
    expect(eurEstimate(500_000, "USD", null)).toBeNull();
  });

  it("shows nothing when the figures are not in dollars", () => {
    expect(eurEstimate(500_000, "EUR", rate)).toBeNull();
    expect(eurEstimate(500_000, "HUF", rate)).toBeNull();
  });

  it("still converts with an old rate, which the page flags as overdue", () => {
    const old = { ...rate, fetchedAt: "2026-12-19T08:00:00.000Z" };
    const now = Date.parse("2026-12-23T10:00:00.000Z");

    expect(eurEstimate(500_000, "USD", old)).toBe("≈ €4,000.00");
    expect(isCheckOverdue(old, now)).toBe(true);
    expect(isCheckOverdue(rate, now)).toBe(false);
  });
});
