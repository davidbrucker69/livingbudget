import { parseAmount } from "@livingbudget/ingest";

/** Every dollar value on screen: $1,234.56. */
export function usd(cents: bigint): string {
  const neg = cents < 0n;
  const a = neg ? -cents : cents;
  const whole = (a / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = (a % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}$${whole}.${frac}`;
}

/** A typed dollar amount to cents, or null when it does not read as one. */
export function dollarsToCents(raw: FormDataEntryValue | null): bigint | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const c = parseAmount(raw.trim(), ".");
  return c === null ? null : c;
}
