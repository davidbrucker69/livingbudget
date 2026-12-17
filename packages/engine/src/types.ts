import type { Cents } from "@livingbudget/money";

/** "YYYY-MM" calendar month. */
export type Month = string;

export type FindingKind = "sales" | "line" | "new" | "cat" | "income" | "savings" | "balance" | "index" | "notice";

/**
 * One engine finding. The engine is the only source of from/to amounts; any
 * explanation text added later is stored separately and never carries amounts.
 */
export interface Finding {
  key: string;
  kind: FindingKind;
  title: string;
  ruleText: string;
  /** Null only for findings with no target amount (e.g. a leftover shortfall). */
  fromCents: Cents | null;
  toCents: Cents | null;
  target: { type: string; id: string | null };
  hold: boolean;
}
