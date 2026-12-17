import { parseAmount } from "./amounts.js";

/** Account types as the business engine buckets them. */
export type LedgerType = "income" | "other_income" | "cost_of_goods_sold" | "expense" | "other_expense";

export interface LedgerMonth {
  /** Account name as the report shows it, with any number kept separately. */
  account: string;
  number: string;
  type: LedgerType;
  /** First day of the month, YYYY-MM-01. */
  month: string;
  /** The books' sign: debits positive, so income is negative. */
  netCents: bigint;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** A month column header: "Jan 2026", "January 2026", "2026-01", "01/2026" or "Jan 1 - Jan 31, 2026". */
export function monthHeader(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  let m = /^([a-z]{3,9})\.?\s+(\d{4})$/.exec(s);
  if (m && MONTHS[m[1]!.slice(0, 3)]) return `${m[2]}-${String(MONTHS[m[1]!.slice(0, 3)]!).padStart(2, "0")}-01`;
  m = /^(\d{4})-(\d{2})$/.exec(s);
  if (m && +m[2]! >= 1 && +m[2]! <= 12) return `${m[1]}-${m[2]}-01`;
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m && +m[1]! >= 1 && +m[1]! <= 12) return `${m[2]}-${m[1]!.padStart(2, "0")}-01`;
  // A one month range, as some reports label their columns.
  m = /^([a-z]{3})[a-z]*\.?\s+1\s*[-\u2013]\s*([a-z]{3})[a-z]*\.?\s+\d{1,2},?\s+(\d{4})$/.exec(s);
  if (m && m[1] === m[2] && MONTHS[m[1]!]) return `${m[3]}-${String(MONTHS[m[1]!]!).padStart(2, "0")}-01`;
  return null;
}

const SECTIONS: [RegExp, LedgerType][] = [
  [/^other income$/, "other_income"],
  [/^(income|revenue|sales|ordinary income\/expenses?|ordinary income)$/, "income"],
  [/^(cost of goods sold|cost of sales|cogs|cost of revenue)$/, "cost_of_goods_sold"],
  [/^other expenses?$/, "other_expense"],
  [/^(expenses?|operating expenses?)$/, "expense"],
];

const SKIP = /^(total\b|gross profit|net (operating )?income|net other income|net profit|net loss|net earnings)/i;

/**
 * Read a profit and loss by month (accounts down the side, one column per month, sections
 * Income, Cost of Goods Sold, Expenses, Other Income, Other Expenses). Totals and subtotals
 * are left out; an account under no known section is rejected rather than guessed.
 */
export function readProfitAndLossByMonth(rows: readonly (readonly string[])[]): { months: LedgerMonth[]; rejected: { line: number; reason: string }[]; monthsFound: string[] } {
  const rejected: { line: number; reason: string }[] = [];
  let headerAt = -1;
  let cols: { index: number; month: string }[] = [];
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const found = rows[i]!.map((c, index) => ({ index, month: monthHeader(String(c ?? "")) })).filter((x): x is { index: number; month: string } => x.month !== null);
    if (found.length >= 1) {
      headerAt = i;
      cols = found;
      break;
    }
  }
  if (headerAt < 0) return { months: [], rejected: [{ line: 1, reason: "No month columns found. Export the profit and loss by month." }], monthsFound: [] };

  const out: LedgerMonth[] = [];
  let section: LedgerType | null = null;
  for (let i = headerAt + 1; i < rows.length; i++) {
    const row = rows[i]!;
    const label = String(row[0] ?? "").trim();
    if (!label) continue;
    const plain = label.toLowerCase().replace(/\s+/g, " ");
    const sec = SECTIONS.find(([re]) => re.test(plain));
    const values = cols.map((c) => String(row[c.index] ?? "").trim());
    if (sec && values.every((v) => v === "")) {
      section = sec[1];
      continue;
    }
    if (SKIP.test(plain)) continue;
    if (values.every((v) => v === "")) continue; // a parent account heading with no amounts of its own
    if (!section) {
      rejected.push({ line: i + 1, reason: `${label} is not under Income, Cost of Goods Sold or Expenses.` });
      continue;
    }
    const num = /^(\d{3,7})\s+(.+)$/.exec(label);
    const account = (num ? num[2]! : label).slice(0, 120);
    const number = num ? num[1]! : "";
    for (const [k, c] of cols.entries()) {
      const v = values[k]!;
      if (v === "") continue;
      const cents = parseAmount(v, ".");
      if (cents === null) {
        rejected.push({ line: i + 1, reason: `${label}: ${v.slice(0, 20)} is not an amount.` });
        continue;
      }
      // Reports show income as positive; the books keep it as a credit.
      const income = section === "income" || section === "other_income";
      out.push({ account, number, type: section, month: c.month, netCents: income ? -cents : cents });
    }
  }
  return { months: out, rejected, monthsFound: [...new Set(cols.map((c) => c.month))].sort() };
}
