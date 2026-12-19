import { describe, expect, it } from "vitest";
import {
  BUSINESS_CHECKUP,
  PERSONAL_CHECKUP,
  businessCheckupTotal,
  personalCheckupTotal,
} from "./checkup-total";

describe("landing checkup totals", () => {
  it("sums the Personal rows before and after Accept", () => {
    expect(personalCheckupTotal(PERSONAL_CHECKUP.groceries)).toBe(2865);
    expect(personalCheckupTotal(PERSONAL_CHECKUP.proposedGroceries)).toBe(2995);
    expect(personalCheckupTotal(PERSONAL_CHECKUP.groceries)).toBe(1850 + 800 + 215);
    expect(personalCheckupTotal(PERSONAL_CHECKUP.proposedGroceries)).toBe(1850 + 930 + 215);
  });

  it("sums the Business rows before and after Accept, Change, and Decline", () => {
    expect(businessCheckupTotal(BUSINESS_CHECKUP.fuel)).toBe(12450);
    expect(businessCheckupTotal(BUSINESS_CHECKUP.proposedFuel)).toBe(12840);
    expect(businessCheckupTotal(2000)).toBe(12600);
    expect(businessCheckupTotal(BUSINESS_CHECKUP.fuel)).toBe(4200 + 1850 + 6400);
    expect(businessCheckupTotal(BUSINESS_CHECKUP.proposedFuel)).toBe(4200 + 2240 + 6400);
  });
});
