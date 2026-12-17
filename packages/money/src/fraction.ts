/**
 * Exact rational numbers over bigint. Every average and ratio in the engine
 * stays a Fraction until a single half-up rounding at the very end (spec §2.2).
 */
const abs = (n: bigint): bigint => (n < 0n ? -n : n);

function gcd(a: bigint, b: bigint): bigint {
  a = abs(a);
  b = abs(b);
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

export class Fraction {
  readonly num: bigint;
  readonly den: bigint;

  constructor(num: bigint, den: bigint = 1n) {
    if (den === 0n) throw new RangeError("Fraction denominator is zero");
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = gcd(num, den) || 1n;
    this.num = num / g;
    this.den = den / g;
  }

  static of(n: bigint | number | Fraction): Fraction {
    if (n instanceof Fraction) return n;
    if (typeof n === "number") {
      if (!Number.isInteger(n)) throw new TypeError(`Fraction.of needs an integer, got ${n}`);
      return new Fraction(BigInt(n));
    }
    return new Fraction(n);
  }

  /** Percent as a fraction, e.g. pct(10) = 1/10. Accepts integer or "12.5"-style string. */
  static pct(p: number | string): Fraction {
    return Fraction.parseDecimal(String(p)).div(Fraction.of(100));
  }

  /** Parse a plain decimal string like "0.25" or "-3.5" exactly. */
  static parseDecimal(s: string): Fraction {
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m) throw new TypeError(`Not a decimal: ${s}`);
    const [, sign, int, frac = ""] = m;
    const den = 10n ** BigInt(frac.length);
    const num = BigInt(int! + frac) * (sign === "-" ? -1n : 1n);
    return new Fraction(num, den);
  }

  static readonly ZERO = new Fraction(0n);
  static readonly ONE = new Fraction(1n);

  add(o: Fraction | bigint): Fraction {
    const b = Fraction.of(o);
    return new Fraction(this.num * b.den + b.num * this.den, this.den * b.den);
  }
  sub(o: Fraction | bigint): Fraction {
    const b = Fraction.of(o);
    return new Fraction(this.num * b.den - b.num * this.den, this.den * b.den);
  }
  mul(o: Fraction | bigint): Fraction {
    const b = Fraction.of(o);
    return new Fraction(this.num * b.num, this.den * b.den);
  }
  div(o: Fraction | bigint): Fraction {
    const b = Fraction.of(o);
    if (b.num === 0n) throw new RangeError("Division by zero");
    return new Fraction(this.num * b.den, this.den * b.num);
  }
  neg(): Fraction {
    return new Fraction(-this.num, this.den);
  }
  abs(): Fraction {
    return this.num < 0n ? this.neg() : this;
  }
  cmp(o: Fraction | bigint): -1 | 0 | 1 {
    const b = Fraction.of(o);
    const l = this.num * b.den;
    const r = b.num * this.den;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  gt(o: Fraction | bigint): boolean {
    return this.cmp(o) > 0;
  }
  gte(o: Fraction | bigint): boolean {
    return this.cmp(o) >= 0;
  }
  lt(o: Fraction | bigint): boolean {
    return this.cmp(o) < 0;
  }
  lte(o: Fraction | bigint): boolean {
    return this.cmp(o) <= 0;
  }
  eq(o: Fraction | bigint): boolean {
    return this.cmp(o) === 0;
  }
  isZero(): boolean {
    return this.num === 0n;
  }
  /** Floor toward negative infinity. */
  floor(): bigint {
    const q = this.num / this.den;
    return this.num < 0n && q * this.den !== this.num ? q - 1n : q;
  }
  /** Ceiling toward positive infinity. */
  ceil(): bigint {
    return -this.neg().floor();
  }
  toString(): string {
    return this.den === 1n ? `${this.num}` : `${this.num}/${this.den}`;
  }
  /** For logs and display only; never feed back into money math. */
  toNumber(): number {
    return Number(this.num) / Number(this.den);
  }
  toJSON(): { num: string; den: string } {
    return { num: this.num.toString(), den: this.den.toString() };
  }
}

export const min = (a: Fraction, b: Fraction): Fraction => (a.lte(b) ? a : b);
export const max = (a: Fraction, b: Fraction): Fraction => (a.gte(b) ? a : b);
