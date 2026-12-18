import { createHash } from "node:crypto";
import { parseAmount } from "./amounts.js";
import { guessDateOrder, parseDate, type DateOrder } from "./dates.js";

/** Which column holds what. Indexes into the row; amount or debit/credit is required. */
export interface ColumnMap {
  date: number;
  amount?: number;
  debit?: number;
  credit?: number;
  /** When the export shows spending as positive numbers in a single amount column. */
  amountSign?: "as_is" | "flip";
  payee: number;
  memo?: number;
  category?: number;
  account?: number;
  dateOrder: DateOrder;
  decimal: "." | "," | "auto";
}

const NAMES: Record<string, RegExp> = {
  date: /^(transaction |posted |post |trans\.? )?date$|^posting date$|^date posted$/i,
  amount: /^(transaction )?amount( \(usd\))?$|^amt$|^value$/i,
  debit: /^(debit|withdrawal|withdrawals|money out|outflow|spent|charges?)( amount)?$/i,
  credit: /^(credit|deposit|deposits|money in|inflow|received|payments?)( amount)?$/i,
  payee: /^(payee|description|merchant|name|details|narrative|transaction description)$/i,
  memo: /^(memo|notes?|reference|extended description)$/i,
  category: /^(category|type|budget category)$/i,
  account: /^(account|account name|card)$/i,
};

/** The first row that looks like a header: two or more of the known column names. */
export function detectHeaderRow(rows: readonly (readonly string[])[], scan = 15): number {
  for (let i = 0; i < Math.min(rows.length, scan); i++) {
    const hits = (rows[i] ?? []).filter((c) => Object.values(NAMES).some((re) => re.test(String(c ?? "").trim()))).length;
    if (hits >= 2) return i;
  }
  return -1;
}

/** Same header names in the same order: same signature, so a saved map applies. */
export function layoutSignature(headers: readonly string[]): string {
  const norm = headers.map((h) => String(h ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("|");
  return createHash("sha256").update(norm).digest("hex");
}

/** Propose a column map from header names, then date and number patterns in the samples. */
export function proposeMap(headers: readonly string[], samples: readonly (readonly string[])[]): ColumnMap | null {
  const find = (k: string) => headers.findIndex((h) => NAMES[k]!.test(String(h ?? "").trim()));
  const col = (i: number) => samples.map((r) => String(r[i] ?? "")).filter((v) => v.trim() !== "");
  let date = find("date");
  if (date < 0) date = headers.findIndex((_, i) => col(i).length > 0 && col(i).every((v) => parseDate(v) !== null || parseDate(v, "DMY") !== null));
  let amount = find("amount");
  const debit = find("debit");
  const credit = find("credit");
  if (amount < 0 && (debit < 0 || credit < 0)) {
    amount = headers.findIndex((_, i) => i !== date && col(i).length > 0 && col(i).every((v) => parseAmount(v) !== null));
  }
  let payee = find("payee");
  if (payee < 0) payee = headers.findIndex((_, i) => i !== date && i !== amount && col(i).some((v) => /[a-z]/i.test(v)));
  if (date < 0 || payee < 0 || (amount < 0 && (debit < 0 || credit < 0))) return null;
  const dates = col(date);
  const numbers = [amount, debit, credit].filter((i) => i >= 0).flatMap(col);
  const commaDecimal = numbers.length > 0 && numbers.every((v) => /,\d{2}\)?-?$/.test(v.trim()) || !/[.,]/.test(v));
  const map: ColumnMap = { date, payee, dateOrder: guessDateOrder(dates), decimal: commaDecimal && numbers.some((v) => v.includes(",")) ? "," : "auto" };
  if (amount >= 0) {
    map.amount = amount;
    map.amountSign = "as_is";
  } else {
    map.debit = debit;
    map.credit = credit;
  }
  for (const k of ["memo", "category", "account"] as const) {
    const i = find(k);
    if (i >= 0 && i !== payee) map[k] = i;
  }
  return map;
}
