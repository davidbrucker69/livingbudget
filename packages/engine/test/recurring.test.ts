import { describe, expect, it } from "vitest";
import { addDays, detectRecurring, dueDates, looksPaid, nthDue, type HistoryCharge } from "../src/index.js";

const ch = (payee: string, postedDate: string, cents: number, categoryId: string | null = "c1"): HistoryCharge => ({
  payee, label: payee.toUpperCase(), postedDate, amountCents: BigInt(cents), categoryId,
});

describe("due dates", () => {
  it("holds month ends", () => {
    expect([0, 1, 2, 3].map((k) => nthDue("2026-01-31", "monthly", k))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    expect(nthDue("2024-02-29", "yearly", 1)).toBe("2025-02-28");
    expect(nthDue("2026-11-15", "quarterly", 1)).toBe("2027-02-15");
  });
  it("steps weekly and every 2 weeks", () => {
    expect(nthDue("2026-12-28", "weekly", 1)).toBe("2027-01-04");
    expect(nthDue("2026-12-20", "biweekly", 2)).toBe("2027-01-17");
  });
  it("semimonthly is the day and 15 days later", () => {
    expect([0, 1, 2, 3].map((k) => nthDue("2026-01-01", "semimonthly", k))).toEqual(["2026-01-01", "2026-01-16", "2026-02-01", "2026-02-16"]);
    expect(nthDue("2026-01-20", "semimonthly", 3)).toBe("2026-02-28");
  });
  it("lists dates in a window, within start and end", () => {
    const s = { startsOn: "2020-03-05", frequency: "monthly" as const };
    expect(dueDates(s, "2026-12-01", "2027-02-10")).toEqual(["2026-12-05", "2027-01-05", "2027-02-05"]);
    expect(dueDates({ ...s, endsOn: "2027-01-10" }, "2026-12-01", "2027-02-10")).toEqual(["2026-12-05", "2027-01-05"]);
    expect(dueDates({ startsOn: "2027-06-01", frequency: "monthly" }, "2026-12-01", "2027-02-10")).toEqual([]);
    expect(dueDates({ startsOn: "2010-01-01", frequency: "weekly" }, "2026-12-20", "2027-01-01")).toEqual(["2026-12-25", "2027-01-01"]);
  });
  it("adds days across a year end", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("detecting repeating charges", () => {
  const today = "2026-12-20";
  it("finds a monthly bill and its next date", () => {
    const h = ["2026-08-03", "2026-09-02", "2026-10-03", "2026-11-03", "2026-12-03"].map((d, i) => ch("streamflix", d, 1599 + (i === 2 ? 50 : 0)));
    const [s] = detectRecurring(h, today);
    expect(s).toMatchObject({ payee: "streamflix", frequency: "monthly", amountCents: 1599n, occurrences: 5, nextDue: "2027-01-03", lastDate: "2026-12-03", categoryId: "c1" });
  });
  it("needs three charges, two for yearly", () => {
    expect(detectRecurring([ch("gym", "2026-11-01", 4000), ch("gym", "2026-12-01", 4000)], today)).toEqual([]);
    const [y] = detectRecurring([ch("domain", "2025-03-10", 1200), ch("domain", "2026-03-10", 1200)], today);
    expect(y).toMatchObject({ frequency: "yearly", nextDue: "2027-03-10" });
  });
  it("skips amounts that wander and gaps that do not fit", () => {
    expect(detectRecurring(["2026-09-01", "2026-10-01", "2026-11-01"].map((d, i) => ch("store", d, [2000, 5000, 2100][i]!)), today)).toEqual([]);
    expect(detectRecurring(["2026-09-01", "2026-09-20", "2026-11-01"].map((d) => ch("cafe", d, 500)), today)).toEqual([]);
  });
  it("drops stopped ones, skipped payees and money in", () => {
    const old = ["2026-03-01", "2026-04-01", "2026-05-01"].map((d) => ch("oldphone", d, 3000));
    expect(detectRecurring(old, today)).toEqual([]);
    const h = ["2026-10-05", "2026-11-05", "2026-12-05"].map((d) => ch("water", d, 4200));
    expect(detectRecurring(h, today, new Set(["water"]))).toEqual([]);
    expect(detectRecurring(h.map((c) => ({ ...c, amountCents: -c.amountCents })), today)).toEqual([]);
  });
  it("counts one charge per day and sorts by next date", () => {
    const a = ["2026-10-10", "2026-11-10", "2026-12-10", "2026-12-10"].map((d) => ch("b-insure", d, 9000));
    const w = ["2026-11-29", "2026-12-06", "2026-12-13", "2026-12-20"].map((d) => ch("a-paper", d, 300));
    const out = detectRecurring([...a, ...w], today);
    expect(out.map((s) => [s.payee, s.frequency, s.occurrences])).toEqual([["a-paper", "weekly", 4], ["b-insure", "monthly", 3]]);
  });
});

describe("looks paid", () => {
  const bill = { categoryId: "c1", payee: "water", amountCents: 4200n };
  it("matches a charge near the date by category or payee, within 10%", () => {
    expect(looksPaid(bill, "2026-12-05", [ch("other", "2026-12-02", 4300, "c1")])).toBe(true);
    expect(looksPaid(bill, "2026-12-05", [ch("water", "2026-12-08", 4000, null)])).toBe(true);
  });
  it("does not match far dates, other categories or other amounts", () => {
    expect(looksPaid(bill, "2026-12-05", [ch("other", "2026-11-29", 4200, "c1")])).toBe(false);
    expect(looksPaid(bill, "2026-12-05", [ch("other", "2026-12-09", 4200, "c1")])).toBe(false);
    expect(looksPaid(bill, "2026-12-05", [ch("other", "2026-12-05", 4200, "c2")])).toBe(false);
    expect(looksPaid(bill, "2026-12-05", [ch("water", "2026-12-05", 5000, "c1")])).toBe(false);
  });
});
