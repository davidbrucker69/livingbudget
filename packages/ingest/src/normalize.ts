import { parseAmount } from "./amounts.js";
import type { ColumnMap } from "./columns.js";
import { parseDate } from "./dates.js";

/** One imported line: income positive, spending negative, integer cents. */
export interface ImportedLine {
  line: number;
  postedDate: string;
  amountCents: bigint;
  payee: string;
  memo: string | null;
  category: string | null;
  account: string | null;
  pending: boolean;
  sourceRef: string | null;
}

export interface Rejected {
  line: number;
  reason: string;
}

/** Apply a confirmed column map to data rows. Rows that do not parse are rejected with a reason.
 * `line` counts rows of the parsed table from firstLine (blank lines are not counted). */
export function applyMap(rows: readonly (readonly string[])[], map: ColumnMap, firstLine = 1): { lines: ImportedLine[]; rejected: Rejected[] } {
  const lines: ImportedLine[] = [];
  const rejected: Rejected[] = [];
  rows.forEach((r, i) => {
    const line = firstLine + i;
    if (r.every((c) => String(c ?? "").trim() === "")) return;
    const date = parseDate(String(r[map.date] ?? ""), map.dateOrder);
    if (!date) return rejected.push({ line, reason: "No date this import can read." });
    let cents: bigint | null;
    if (map.amount !== undefined) {
      cents = parseAmount(String(r[map.amount] ?? ""), map.decimal);
      if (cents !== null && map.amountSign === "flip") cents = -cents;
    } else {
      const d = parseAmount(String(r[map.debit!] ?? ""), map.decimal);
      const c = parseAmount(String(r[map.credit!] ?? ""), map.decimal);
      cents = d === null && c === null ? null : (c ?? 0n) - (d === null ? 0n : d < 0n ? -d : d);
    }
    if (cents === null) return rejected.push({ line, reason: "No amount this import can read." });
    const text = (k?: number) => (k === undefined ? null : String(r[k] ?? "").trim() || null);
    lines.push({
      line,
      postedDate: date,
      amountCents: cents,
      payee: text(map.payee) ?? "",
      memo: text(map.memo),
      category: text(map.category),
      account: text(map.account),
      pending: false,
      sourceRef: null,
    });
  });
  return { lines, rejected };
}
