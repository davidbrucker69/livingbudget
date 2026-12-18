import { createHash } from "node:crypto";

/** Payee text reduced to what identifies the merchant: case, punctuation, card and store numbers dropped. */
export function normalizePayee(payee: string): string {
  return payee
    .toLowerCase()
    .replace(/\b(pos|debit|credit|purchase|card|visa|mc|ach|ppd|web|id|ref|recurring|payment)\b/g, " ")
    .replace(/#?\d{3,}/g, " ")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface FingerprintInput {
  accountKey: string;
  postedDate: string;
  amountCents: bigint;
  payee: string;
}

/**
 * Fingerprints for a batch: hash of account + date + amount + normalized payee, plus an
 * occurrence counter so two identical same-day purchases stay two. The same file imported
 * twice, or an overlapping file, yields the same fingerprints, so nothing is counted twice.
 */
export function fingerprints<T extends FingerprintInput>(lines: readonly T[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = [l.accountKey, l.postedDate, l.amountCents.toString(), normalizePayee(l.payee)].join("|");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return createHash("sha256").update(`${base}|${n}`).digest("hex");
  });
}
