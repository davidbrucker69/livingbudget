import { describe, expect, it } from "vitest";
import {
  ALLOW_PROMOTION_CODES,
  PUBLIC_FREE_TIER,
  TRIAL_PERIOD_DAYS,
  checkoutSubmitMessage,
  publicBilling,
  publicPlan,
  signupHref,
  wantsFree,
} from "../src/offer.js";

describe("public offer", () => {
  it("keeps the 30-day trial, offers Free with no card, and leaves promo codes off", () => {
    expect(TRIAL_PERIOD_DAYS).toBe(30);
    expect(PUBLIC_FREE_TIER).toBe(true);
    expect(wantsFree("free")).toBe(true);
    expect(wantsFree("personal")).toBe(false);
    expect(publicPlan("free")).toBeNull();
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

  it("names WordPress Pro on the plugin checkout and never throws", () => {
    const pro = checkoutSubmitMessage("plugin_pro", "year");
    expect(pro).toContain("Living Budget for WordPress Pro");
    expect(pro).toContain("$99.00 per site per year");
    expect(pro).toContain("30-day trial");
    expect(pro).not.toMatch(/[\u2013\u2014]/);
    expect(() => checkoutSubmitMessage("plugin_pro", "month")).not.toThrow();
    expect(checkoutSubmitMessage("plugin_pro", "month")).toContain("$99.00");
  });
});
