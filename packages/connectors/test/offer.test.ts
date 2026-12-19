import { describe, expect, it } from "vitest";
import {
  ALLOW_PROMOTION_CODES,
  PUBLIC_FREE_TIER,
  TRIAL_PERIOD_DAYS,
  checkoutSubmitMessage,
  publicBilling,
  publicPlan,
  signupHref,
} from "../src/offer.js";

describe("public offer", () => {
  it("keeps the 30-day trial, hides the Free forever tier, and leaves promo codes off", () => {
    expect(TRIAL_PERIOD_DAYS).toBe(30);
    expect(PUBLIC_FREE_TIER).toBe(false);
    expect(ALLOW_PROMOTION_CODES).toBe(false);
  });

  it("maps public plan and billing query values", () => {
    expect(publicPlan("personal")?.paidPlan).toBe("personal_paid");
    expect(publicPlan("business")?.paidPlan).toBe("business_paid");
    expect(publicPlan("business-multi")?.chooseLabel).toBe("Choose Multi-Entity");
    expect(publicBilling("yearly")).toBe("yearly");
    expect(publicBilling("month")).toBe("monthly");
    expect(signupHref("business", "yearly")).toBe("/signup?plan=business&billing=yearly");
  });

  it("writes checkout copy with two-decimal renewal prices and no dashes", () => {
    const yearly = checkoutSubmitMessage("business_paid", "year");
    expect(yearly).toContain("$278.00");
    expect(yearly).toContain("30-day trial");
    expect(yearly).not.toMatch(/[\u2013\u2014]/);
    expect(checkoutSubmitMessage("personal_paid", "month")).toContain("$4.99");
    expect(checkoutSubmitMessage("business_multi", "year")).toContain("$566.00");
  });
});
