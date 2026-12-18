import { describe, expect, it } from "vitest";
import { monthHeader, readProfitAndLossByMonth } from "../src/books.js";
import { readDelimited } from "../src/formats.js";

// A made up profit and loss by month, laid out the way accounting exports usually are.
const PL = `Made Up Landscaping LLC
Profit and Loss
January - March 2026

,Jan 2026,Feb 2026,Mar 2026,Total
Income,,,,
4000 Sales,"12,000.00","13,500.50","11,000.00","36,500.50"
Total Income,"12,000.00","13,500.50","11,000.00","36,500.50"
Cost of Goods Sold,,,,
Materials,"3,000.00","3,100.00","2,900.00","9,000.00"
Total Cost of Goods Sold,"3,000.00","3,100.00","2,900.00","9,000.00"
Gross Profit,"9,000.00","10,400.50","8,100.00","27,500.50"
Expenses,,,,
Office rent,"2,000.00","2,000.00","2,000.00","6,000.00"
Software,150.00,,(25.00),125.00
Total Expenses,"2,150.00","2,000.00","1,975.00","6,125.00"
Net Income,"6,850.00","8,400.50","6,125.00","21,375.50"
`;

describe("profit and loss by month", () => {
  it("reads month headers in the usual spellings", () => {
    expect(monthHeader("Jan 2026")).toBe("2026-01-01");
    expect(monthHeader("September 2026")).toBe("2026-09-01");
    expect(monthHeader("2026-11")).toBe("2026-11-01");
    expect(monthHeader("3/2026")).toBe("2026-03-01");
    expect(monthHeader("Total")).toBeNull();
  });

  it("keeps accounts by section with the books' sign and leaves totals out", () => {
    const r = readProfitAndLossByMonth(readDelimited(PL));
    expect(r.rejected).toEqual([]);
    expect(r.monthsFound).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    const pick = (a: string, m: string) => r.months.find((x) => x.account === a && x.month === m);
    expect(pick("Sales", "2026-02-01")).toEqual({ account: "Sales", number: "4000", type: "income", month: "2026-02-01", netCents: -1350050n });
    expect(pick("Materials", "2026-01-01")?.type).toBe("cost_of_goods_sold");
    expect(pick("Software", "2026-02-01")).toBeUndefined();
    expect(pick("Software", "2026-03-01")?.netCents).toBe(-2500n);
    expect(r.months.some((x) => /total|gross|net/i.test(x.account))).toBe(false);
    expect(r.months).toHaveLength(11);
  });
});
