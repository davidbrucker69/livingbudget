import { describe, expect, it } from "vitest";
import { goalPace } from "../src/index.js";

const base = { targetCents: 300_000n, savedCents: 60_000n, today: "2026-12-20", targetDate: "2027-06-30", recentMonthlyCents: [40_000n, 40_000n, 40_000n] };

describe("goal pace", () => {
  it("works out what a dated goal needs each month and whether the pace covers it", () => {
    expect(goalPace(base)).toEqual({ remainingCents: 240_000n, pct: 20, monthsLeft: 6, monthlyNeededCents: 40_000n, paceCents: 40_000n, projectedMonth: "2027-06", status: "on_track" });
    expect(goalPace({ ...base, recentMonthlyCents: [30_000n, 35_000n, 39_999n] })).toMatchObject({ paceCents: 35_000n, status: "behind", projectedMonth: "2027-07" });
  });
  it("rounds the monthly need up to the cent and the percent down", () => {
    expect(goalPace({ ...base, targetCents: 100_000n, savedCents: 33_333n, targetDate: "2027-03-01" })).toMatchObject({ monthsLeft: 3, monthlyNeededCents: 22_223n, pct: 33 });
  });
  it("needs at least one month, even when the date is this month or past", () => {
    expect(goalPace({ ...base, targetDate: "2026-12-31" })).toMatchObject({ monthsLeft: 1, monthlyNeededCents: 240_000n });
    expect(goalPace({ ...base, targetDate: "2026-01-01" })).toMatchObject({ monthsLeft: 1 });
  });
  it("handles reached, no date and no pace", () => {
    expect(goalPace({ ...base, savedCents: 310_000n })).toMatchObject({ remainingCents: 0n, pct: 100, status: "reached", monthlyNeededCents: 0n, projectedMonth: "2026-12" });
    expect(goalPace({ ...base, targetDate: null })).toMatchObject({ status: "no_date", monthsLeft: null, monthlyNeededCents: null, projectedMonth: "2027-06" });
    expect(goalPace({ ...base, recentMonthlyCents: [] })).toMatchObject({ paceCents: 0n, projectedMonth: null, status: "behind" });
    expect(goalPace({ ...base, recentMonthlyCents: [-5_000n] })).toMatchObject({ paceCents: -5_000n, projectedMonth: null });
  });
});
