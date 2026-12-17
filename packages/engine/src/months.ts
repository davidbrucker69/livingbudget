import type { Month } from "./types.js";

export function parseMonth(m: Month): { y: number; m: number } {
  const r = /^(\d{4})-(\d{2})$/.exec(m);
  if (!r) throw new TypeError(`Bad month: ${m}`);
  const mm = Number(r[2]);
  if (mm < 1 || mm > 12) throw new RangeError(`Bad month: ${m}`);
  return { y: Number(r[1]), m: mm };
}

export function addMonths(m: Month, n: number): Month {
  const { y, m: mm } = parseMonth(m);
  const idx = y * 12 + (mm - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
}

export function monthDiff(a: Month, b: Month): number {
  const A = parseMonth(a);
  const B = parseMonth(b);
  return B.y * 12 + B.m - (A.y * 12 + A.m);
}

/** Inclusive list of months from a to b. */
export function monthRange(a: Month, b: Month): Month[] {
  const n = monthDiff(a, b);
  const out: Month[] = [];
  for (let i = 0; i <= n; i++) out.push(addMonths(a, i));
  return out;
}

/** Month of an ISO date "YYYY-MM-DD". */
export const monthOf = (isoDate: string): Month => isoDate.slice(0, 7);

const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthLabel(m: Month): string {
  const { y, m: mm } = parseMonth(m);
  return `${NAMES[mm - 1]} ${y}`;
}
export function rangeLabel(a: Month, b: Month): string {
  if (a === b) return monthLabel(a);
  const A = parseMonth(a);
  const B = parseMonth(b);
  return A.y === B.y ? `${NAMES[A.m - 1]}\u2013${NAMES[B.m - 1]} ${B.y}` : `${monthLabel(a)}\u2013${monthLabel(b)}`;
}
