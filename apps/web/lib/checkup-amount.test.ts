import { describe, expect, it } from "vitest";
import { CHECKUP_AMOUNT_ERROR, CHECKUP_NEGATIVE_ERROR, parseCheckupAmount } from "./checkup-amount";

describe("landing checkup Change amount", () => {
  it("accepts plain, dollar, and comma amounts", () => {
    expect(parseCheckupAmount("900")).toEqual({ ok: true, amount: 900 });
    expect(parseCheckupAmount("$1,000.50")).toEqual({ ok: true, amount: 1000.5 });
    expect(parseCheckupAmount(" 930.00 ")).toEqual({ ok: true, amount: 930 });
  });

  it("rejects negative amounts instead of dropping the minus sign", () => {
    expect(parseCheckupAmount("-50")).toEqual({ ok: false, error: CHECKUP_NEGATIVE_ERROR });
    expect(parseCheckupAmount("-$50.00")).toEqual({ ok: false, error: CHECKUP_NEGATIVE_ERROR });
    expect(parseCheckupAmount("(50)")).toEqual({ ok: false, error: CHECKUP_NEGATIVE_ERROR });
  });

  it("rejects zero, empty, and non-numeric input with a message", () => {
    for (const bad of ["0", "0.00", "", "   ", "abc", "12abc", "1.2.3", "--5"]) {
      expect(parseCheckupAmount(bad).ok, bad).toBe(false);
    }
    expect(parseCheckupAmount("abc")).toEqual({ ok: false, error: CHECKUP_AMOUNT_ERROR });
  });
});
