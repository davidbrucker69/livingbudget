import type { Tx } from "@livingbudget/db";
import { addMonths, type Month } from "@livingbudget/engine";
import type { Cents } from "@livingbudget/money";
import type { Caller } from "./access.js";
import { loadBudget, monthDate, personalFigures, versionInForce } from "./plans.js";

export interface VsActualRow {
  categoryId: string;
  name: string;
  kind: string;
  plannedCents: Cents;
  actualCents: Cents;
  /** Positive is better than plan: spent less, or earned more. */
  differenceCents: Cents;
}

/**
 * Budget against actual for one month, against the version in force that month, so a later
 * change never rewrites how an earlier month compared. With no version yet, the live plan.
 */
export async function personalVsActual(tx: Tx, _c: Caller, budgetId: string, month: Month) {
  await loadBudget(tx, budgetId, "personal");
  const v = await versionInForce(tx, budgetId, month);
  const plan = (v?.figures ?? (await personalFigures(tx, budgetId)))[month] ?? {};
  const cats = await tx`SELECT id, name, kind FROM categories WHERE active ORDER BY name, id`;
  const sums = await tx`SELECT category_id, sum(amount_cents)::bigint AS total FROM transactions
    WHERE posted_date >= ${monthDate(month)} AND posted_date < ${monthDate(addMonths(month, 1))}
      AND NOT transfer AND NOT pending AND category_id IS NOT NULL
    GROUP BY category_id`;
  const byCat = new Map(sums.map((s) => [s.category_id as string, s.total as bigint]));
  const rows: VsActualRow[] = cats.map((cat) => {
    const income = cat.kind === "income";
    const signed = byCat.get(cat.id as string) ?? 0n;
    const actual = income ? signed : -signed;
    const planned = BigInt(plan[cat.id as string] ?? "0");
    return {
      categoryId: cat.id as string,
      name: cat.name as string,
      kind: cat.kind as string,
      plannedCents: planned,
      actualCents: actual,
      differenceCents: income ? actual - planned : planned - actual,
    };
  });
  return { month, versionNo: v?.versionNo ?? null, rows };
}
