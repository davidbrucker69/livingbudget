import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { Fraction, roundHalfUp, largestRemainderSplit, proportionalSpreadLastRemainder, formatUsd, ceilTo, floorTo } from "../src/index.js";

describe("Fraction", () => {
  it("normalizes and compares exactly", () => {
    expect(new Fraction(2n, 4n).toString()).toBe("1/2");
    expect(new Fraction(1n, -3n).toString()).toBe("-1/3");
    expect(Fraction.pct(10).eq(new Fraction(1n, 10n))).toBe(true);
    expect(Fraction.pct("12.5").eq(new Fraction(1n, 8n))).toBe(true);
    expect(new Fraction(-7n, 2n).floor()).toBe(-4n);
    expect(new Fraction(-7n, 2n).ceil()).toBe(-3n);
  });
});

describe("roundHalfUp", () => {
  it("rounds halves away from zero to the unit", () => {
    expect(roundHalfUp(new Fraction(17280n), 100n)).toBe(17300n); // $172.80 -> $173
    expect(roundHalfUp(new Fraction(15n, 10n))).toBe(2n);
    expect(roundHalfUp(new Fraction(-15n, 10n))).toBe(-2n);
    expect(roundHalfUp(new Fraction(14n, 10n))).toBe(1n);
    expect(roundHalfUp(3_249_999n, 10_000n)).toBe(3_250_000n);
    expect(ceilTo(36_001n, 500n)).toBe(36_500n);
    expect(floorTo(8_099n, 500n)).toBe(8_000n);
  });
});

describe("largestRemainderSplit", () => {
  it("adds back exactly (property)", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10_000_000_000n }),
        fc.array(fc.bigInt({ min: 0n, max: 1_000_000n }), { minLength: 1, maxLength: 12 }),
        (amount, weights) => {
          const s = largestRemainderSplit(amount, weights);
          if (weights.every((w) => w === 0n)) return s === null;
          return s !== null && s.reduce((a, b) => a + b, 0n) === amount && s.every((x) => x >= 0n);
        },
      ),
    );
  });
  it("gives leftover cents to largest remainders, ties in list order", () => {
    expect(largestRemainderSplit(100n, [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(largestRemainderSplit(10n, [0n, 0n])).toBeNull();
  });
});

describe("proportionalSpreadLastRemainder", () => {
  it("never loses a cent", () => {
    expect(proportionalSpreadLastRemainder(100n, [1n, 1n, 1n])).toEqual([33n, 33n, 34n]);
  });
});

describe("formatUsd", () => {
  it("formats whole dollars with separators", () => {
    expect(formatUsd(93_000n)).toBe("$930");
    expect(formatUsd(3_200_000n)).toBe("$32,000");
    expect(formatUsd(-50_000n)).toBe("-$500");
    expect(formatUsd(10_584n, true)).toBe("$105.84");
  });
});
