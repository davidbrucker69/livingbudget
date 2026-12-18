import { normalizePayee } from "./fingerprint.js";

export interface Rule {
  categoryId: string;
  payeeContains: string | null;
  amountMinCents: bigint | null;
  amountMaxCents: bigint | null;
  accountId: string | null;
}

export interface CategoryRef {
  id: string;
  name: string;
}

/** A small built-in merchant table: payee words to a category name, matched case-free. */
export const MERCHANT_TABLE: readonly [RegExp, string][] = [
  [/\b(kroger|safeway|aldi|publix|whole foods|trader joe|hy vee|wegmans|grocery|market)\b/, "Groceries"],
  [/\b(shell|exxon|chevron|bp|quiktrip|qt|casey|marathon|sunoco|fuel|gas)\b/, "Gas"],
  [/\b(netflix|spotify|hulu|disney|youtube premium|apple com bill|audible|prime video)\b/, "Subscriptions"],
  [/\b(starbucks|mcdonald|chipotle|doordash|grubhub|uber eats|restaurant|cafe|pizza)\b/, "Dining"],
  [/\b(evergy|ameren|duke energy|xcel|pg&e|water|utility|utilities|electric)\b/, "Utilities"],
];

/**
 * The category for a line, in the spec's order: the user's own rules, then the category in
 * the file, then the merchant table. Returns null for uncategorized. A classifier may later
 * suggest one for the user to confirm; nothing here sets an amount.
 */
export function categorize(
  line: { payee: string; amountCents: bigint; accountId: string; fileCategory: string | null },
  rules: readonly Rule[],
  categories: readonly CategoryRef[],
): { categoryId: string | null; via: "rule" | "file" | "merchant" | null } {
  const payee = normalizePayee(line.payee);
  for (const r of rules) {
    if (r.payeeContains && !payee.includes(normalizePayee(r.payeeContains))) continue;
    if (r.amountMinCents !== null && line.amountCents < r.amountMinCents) continue;
    if (r.amountMaxCents !== null && line.amountCents > r.amountMaxCents) continue;
    if (r.accountId && r.accountId !== line.accountId) continue;
    return { categoryId: r.categoryId, via: "rule" };
  }
  const byName = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const fromFile = line.fileCategory ? byName.get(line.fileCategory.trim().toLowerCase()) : undefined;
  if (fromFile) return { categoryId: fromFile, via: "file" };
  for (const [re, name] of MERCHANT_TABLE) {
    if (re.test(payee)) {
      const id = byName.get(name.toLowerCase());
      if (id) return { categoryId: id, via: "merchant" };
    }
  }
  return { categoryId: null, via: null };
}
