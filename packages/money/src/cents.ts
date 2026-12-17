import { Fraction } from "./fraction.js";

/** Money is always integer cents, carried as bigint. */
export type Cents = bigint;

export const dollars = (d: number): Cents => {
  if (!Number.isInteger(d)) throw new TypeError("dollars() takes whole dollars; use cents for fractions");
  return BigInt(d) * 100n;
};

/**
 * Round a value (in cents) half-up to a multiple of `unit` cents.
 * "Half-up" here means half away from zero, so it is symmetric for negatives.
 */
export function roundHalfUp(value: Fraction | Cents, unit: Cents = 1n): Cents {
  if (unit <= 0n) throw new RangeError("rounding unit must be positive");
  const v = Fraction.of(value).div(unit);
  const a = v.abs();
  const q = a.floor();
  const rem = a.sub(q);
  const rounded = rem.gte(new Fraction(1n, 2n)) ? q + 1n : q;
  return (v.num < 0n ? -rounded : rounded) * unit;
}

/** Round up (toward +infinity) to a multiple of unit. */
export function ceilTo(value: Fraction | Cents, unit: Cents = 1n): Cents {
  return Fraction.of(value).div(unit).ceil() * unit;
}

/** Round down (toward -infinity) to a multiple of unit. */
export function floorTo(value: Fraction | Cents, unit: Cents = 1n): Cents {
  return Fraction.of(value).div(unit).floor() * unit;
}

/**
 * Split `amount` cents by `weights` (spec §2.2.3): each share is rounded down to
 * whole cents and the leftover cents go one at a time to the largest remainders,
 * ties in list order. Shares always add back to `amount`. Zero total weight
 * splits nothing (returns null).
 */
export function largestRemainderSplit(amount: Cents, weights: readonly (Fraction | bigint)[]): Cents[] | null {
  if (amount < 0n) throw new RangeError("amount must be non-negative");
  const ws = weights.map((w) => Fraction.of(w));
  if (ws.some((w) => w.num < 0n)) throw new RangeError("weights must be non-negative");
  const total = ws.reduce((a, w) => a.add(w), Fraction.ZERO);
  if (total.isZero()) return null;
  const exact = ws.map((w) => Fraction.of(amount).mul(w).div(total));
  const shares = exact.map((e) => e.floor());
  let left = amount - shares.reduce((a, s) => a + s, 0n);
  const order = exact
    .map((e, i) => ({ i, rem: e.sub(shares[i]!) }))
    .sort((a, b) => b.rem.cmp(a.rem) || a.i - b.i);
  for (const { i } of order) {
    if (left === 0n) break;
    shares[i]! += 1n;
    left -= 1n;
  }
  return shares;
}

/** Spread `amount` over existing values in proportion, remainder on the last item (spec §2.2.2). */
export function proportionalSpreadLastRemainder(amount: Cents, basis: readonly Cents[]): Cents[] | null {
  const total = basis.reduce((a, b) => a + b, 0n);
  if (basis.length === 0 || total === 0n) return null;
  const out = basis.map((b) => Fraction.of(amount).mul(b).div(total).floor());
  const used = out.reduce((a, b) => a + b, 0n);
  out[out.length - 1]! += amount - used;
  return out;
}

/** Whole-dollar display, e.g. 93000n -> "$930", -50000n -> "-$500". Cents shown only when non-zero and `withCents`. */
export function formatUsd(c: Cents, withCents = false): string {
  const neg = c < 0n;
  const a = neg ? -c : c;
  const whole = a / 100n;
  const cents = a % 100n;
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const tail = withCents || cents !== 0n ? `.${cents.toString().padStart(2, "0")}` : "";
  return `${neg ? "-" : ""}$${w}${withCents ? tail : ""}`;
}
