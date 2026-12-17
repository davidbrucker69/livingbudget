import type { Cents } from "@livingbudget/money";
import type { Month } from "../types.js";
import type { CategoryKind, MonthlyActual } from "./engine.js";

export interface PersonalTxn {
  postedDate: string; // YYYY-MM-DD in the household's time zone
  amountCents: Cents; // signed: income positive, spending negative
  categoryId: string | null;
  groupId?: string;
  groupName?: string;
  transfer: boolean;
  pending: boolean;
  oneTime: boolean;
}

/**
 * Roll transactions into monthly per-category magnitudes for the engine.
 * Transfers, pending and one-time transactions are left out of the pace.
 */
export function aggregatePersonal(txns: PersonalTxn[], kindOf: (categoryId: string) => CategoryKind | undefined): MonthlyActual[] {
  const map = new Map<string, MonthlyActual>();
  for (const t of txns) {
    if (t.transfer || t.pending || t.oneTime) continue;
    const month: Month = t.postedDate.slice(0, 7);
    const kind = t.categoryId ? kindOf(t.categoryId) : undefined;
    const magnitude = kind === "income" ? t.amountCents : -t.amountCents;
    const categoryId = kind ? t.categoryId : null;
    const groupId = categoryId ? undefined : t.groupId ?? t.categoryId ?? "uncategorized";
    const key = `${month}|${categoryId ?? ""}|${groupId ?? ""}`;
    const cur = map.get(key) ?? { month, categoryId, groupId, groupName: t.groupName, amountCents: 0n, txnCount: 0 };
    cur.amountCents += magnitude;
    cur.txnCount += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => (a.month + (a.categoryId ?? "") + (a.groupId ?? "")).localeCompare(b.month + (b.categoryId ?? "") + (b.groupId ?? "")));
}
