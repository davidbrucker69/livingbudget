import type { Tx } from "@livingbudget/db";
import {
  addMonths,
  aggregatePersonal,
  PERSONAL_DEFAULTS,
  runPersonalRules,
  validatePersonalParams,
  type CategoryKind,
  type Finding,
  type Month,
  type PersonalCategory,
  type PersonalInput,
  type PersonalParams,
  type PersonalResult,
  type PersonalTxn,
} from "@livingbudget/engine";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { badInput } from "./errors.js";
import {
  budgetMonths,
  loadBudget,
  monthDate,
  monthlyEquivalent,
  versionFigures,
  writeVersionIfMoved,
  type BudgetRow,
  type Figures,
} from "./plans.js";

/** Settings are stored as JSON: amounts as strings. */
export function paramsFromJson(raw: Record<string, unknown>): PersonalParams {
  const p: PersonalParams = { ...PERSONAL_DEFAULTS };
  const big = (v: unknown, d: bigint) => (typeof v === "string" && /^\d{1,12}$/.test(v) ? BigInt(v) : d);
  const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  p.minDataMonths = num(raw.minDataMonths, p.minDataMonths);
  p.trailingMonths = num(raw.trailingMonths, p.trailingMonths);
  p.forwardMonths = num(raw.forwardMonths, p.forwardMonths);
  p.overPct = num(raw.overPct, p.overPct);
  p.underPct = num(raw.underPct, p.underPct);
  p.categoryFloorCents = big(raw.categoryFloorCents, p.categoryFloorCents);
  p.incomePct = num(raw.incomePct, p.incomePct);
  p.incomeFloorCents = big(raw.incomeFloorCents, p.incomeFloorCents);
  p.newCategoryFloorCents = big(raw.newCategoryFloorCents, p.newCategoryFloorCents);
  p.categoryUnitCents = big(raw.categoryUnitCents, p.categoryUnitCents);
  p.incomeUnitCents = big(raw.incomeUnitCents, p.incomeUnitCents);
  p.reproposePct = num(raw.reproposePct, p.reproposePct);
  p.balancingCapPct = num(raw.balancingCapPct, p.balancingCapPct);
  const sf = raw.savingsFloor as { kind?: string; cents?: string; pct?: number } | undefined;
  if (sf?.kind === "amount") p.savingsFloor = { kind: "amount", cents: big(sf.cents, 0n) };
  else if (sf?.kind === "pct_of_income" && typeof sf.pct === "number") p.savingsFloor = { kind: "pct_of_income", pct: sf.pct };
  const problems = validatePersonalParams(p);
  if (problems.length) throw badInput(`Checkup settings: ${problems.map((x) => `${x.field} ${x.message}`).join("; ")}`);
  return p;
}

export const paramsToJson = (p: PersonalParams) => JSON.parse(JSON.stringify(p, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));

/** The month whose plan a review reads: the review month, kept inside the budget's months. */
export function planMonthFor(budget: BudgetRow, reviewMonth: Month): Month {
  const months = budgetMonths(budget);
  if (reviewMonth < months[0]!) return months[0]!;
  if (reviewMonth > months[11]!) return months[11]!;
  return reviewMonth;
}

/**
 * Everything the personal engine reads, from the database. The plan comes from `figures`
 * (a stored version) so an acceptance can re-run the engine on exactly what the review saw.
 */
export async function personalEngineInput(
  tx: Tx,
  budget: BudgetRow,
  reviewMonth: Month,
  params: PersonalParams,
  figures: Figures,
): Promise<PersonalInput> {
  const planMonth = planMonthFor(budget, reviewMonth);
  const plan = figures[planMonth] ?? {};
  const cats = await tx`SELECT id, name, kind, flexible, priority, monthly_bill FROM categories WHERE active ORDER BY id`;
  const categories: PersonalCategory[] = cats.map((c) => ({
    id: c.id as string,
    name: c.name as string,
    kind: c.kind as CategoryKind,
    plannedCents: BigInt(plan[c.id as string] ?? "0"),
    flexible: c.flexible as boolean,
    priority: Number(c.priority),
    monthlyBill: c.monthly_bill as boolean,
  }));
  const kindOf = new Map(categories.map((c) => [c.id, c.kind]));

  const from = monthDate(addMonths(reviewMonth, -params.trailingMonths));
  const to = monthDate(reviewMonth);
  const txns = await tx`SELECT to_char(posted_date, 'YYYY-MM-DD') AS d, amount_cents, category_id, normalized_payee, payee,
      transfer, pending, one_time
    FROM transactions WHERE posted_date >= ${from} AND posted_date < ${to} ORDER BY posted_date, id`;
  // Uncategorized spending is grouped by merchant; the group's name is its first payee by date.
  const names = new Map<string, string>();
  const rows: PersonalTxn[] = txns.map((t) => {
    const catId = t.category_id as string | null;
    const known = catId !== null && kindOf.has(catId);
    const groupId = known ? undefined : (t.normalized_payee as string) || "uncategorized";
    if (groupId && !names.has(groupId)) names.set(groupId, ((t.payee as string) || "Uncategorized").slice(0, 60));
    return {
      postedDate: t.d as string,
      amountCents: t.amount_cents as bigint,
      categoryId: known ? catId : null,
      groupId,
      groupName: groupId ? names.get(groupId) : undefined,
      transfer: t.transfer as boolean,
      pending: t.pending as boolean,
      oneTime: t.one_time as boolean,
    };
  });
  const actuals = aggregatePersonal(rows, (id) => kindOf.get(id));

  const start = monthDate(reviewMonth);
  const end = monthDate(addMonths(reviewMonth, 1));
  const cm = await tx`SELECT id, category_id, name, amount_cents, frequency, locked FROM commitments
    WHERE active AND starts_on < ${end} AND (ends_on IS NULL OR ends_on >= ${start}) ORDER BY id`;
  const commitments = cm.map((r) => ({
    id: r.id as string,
    categoryId: r.category_id as string,
    name: r.name as string,
    monthlyCents: monthlyEquivalent(r.amount_cents as bigint, r.frequency as string),
    locked: r.locked as boolean,
  }));
  return { reviewMonth, categories, actuals, commitments, params };
}

async function loadParams(tx: Tx, budgetId: string): Promise<PersonalParams> {
  const [s] = await tx`SELECT params FROM review_settings WHERE budget_id = ${budgetId}`;
  return paramsFromJson((s?.params as Record<string, unknown>) ?? {});
}

/**
 * Gap 2 default: decline memory applies on every plan. A declined amount is not proposed
 * again until the engine's new amount differs from it by more than the re-propose percent.
 * Findings with no amount (a leftover shortfall) are never held back.
 */
export function suppressedByDecline(f: Finding, declinedTo: bigint | null, reproposePct: number): boolean {
  if (f.toCents === null || declinedTo === null) return false;
  const moved = f.toCents > declinedTo ? f.toCents - declinedTo : declinedTo - f.toCents;
  if (declinedTo === 0n) return moved === 0n;
  // moved / declined <= pct / 100, kept exact in whole numbers.
  return moved * 10_000n <= BigInt(Math.round(reproposePct * 100)) * declinedTo;
}

export interface CheckupResult {
  reviewId: string;
  versionNo: number | null;
  skippedReason: string | null;
  proposals: { id: string; key: string; status: "open" | "suppressed" }[];
  projectedSurplusCents: bigint | null;
}

/**
 * Run a personal checkup: the engine on the stored plan and the imported transactions, its
 * findings stored as proposals. Open proposals from earlier checkups are replaced.
 */
export async function runPersonalCheckup(
  tx: Tx,
  c: Caller,
  budgetId: string,
  reviewMonth: Month,
  opts: { kind?: "manual" | "scheduled"; periodKey?: string } = {},
): Promise<CheckupResult> {
  requireFeature(c, "checkup");
  if (opts.kind === "scheduled") requireFeature(c, "scheduled_reviews");
  requireEdit(c);
  const budget = await loadBudget(tx, budgetId, "personal");
  if (budget.status === "archived") throw badInput("An archived budget has no checkups.");
  const params = await loadParams(tx, budgetId);

  // The review reads a stored version, so record one first if the plan moved since the last.
  const [hasAny] = await tx`SELECT 1 AS x FROM budget_versions WHERE budget_id = ${budgetId} LIMIT 1`;
  await writeVersionIfMoved(tx, c, budgetId, hasAny ? "manual_edit" : "activation", planMonthFor(budget, reviewMonth));
  const [last] = await tx`SELECT version_no FROM budget_versions WHERE budget_id = ${budgetId} ORDER BY version_no DESC LIMIT 1`;
  const versionNo = last ? Number(last.version_no) : null;
  const figures = versionNo ? ((await versionFigures(tx, budgetId, versionNo)) ?? {}) : {};

  const input = await personalEngineInput(tx, budget, reviewMonth, params, figures);
  const result: PersonalResult = runPersonalRules(input);

  const kind = opts.kind ?? "manual";
  const [review] = await tx`INSERT INTO reviews (tenant_id, budget_id, kind, period_key, run_by, model_state, summary, params, version_no)
    VALUES (${c.tenantId}, ${budgetId}, ${kind}, ${kind === "scheduled" ? (opts.periodKey ?? null) : null}, ${c.userId},
      'skipped', ${result.skippedReason}, ${tx.json({ reviewMonth, engine: paramsToJson(params) })}, ${versionNo})
    RETURNING id`;
  const reviewId = review!.id as string;

  await tx`UPDATE proposals SET status = 'replaced' WHERE budget_id = ${budgetId} AND status = 'open'`;

  const proposals: CheckupResult["proposals"] = [];
  for (const f of result.findings) {
    const [d] = await tx`SELECT declined_to_cents FROM decline_memory WHERE budget_id = ${budgetId} AND key = ${f.key}
      ORDER BY declined_at DESC, id DESC LIMIT 1`;
    const held = d ? suppressedByDecline(f, (d.declined_to_cents as bigint | null) ?? null, params.reproposePct) : false;
    const status = held ? "suppressed" : "open";
    const detail = f.kind === "new" ? { groupName: f.title.replace(/^Add a category for /, "") } : {};
    const [p] = await tx`INSERT INTO proposals (tenant_id, review_id, budget_id, key, kind, title, rule_text, hold, from_cents, to_cents,
        target_type, target_id, target_detail, status)
      VALUES (${c.tenantId}, ${reviewId}, ${budgetId}, ${f.key}, ${f.kind}, ${f.title}, ${f.ruleText}, ${f.hold}, ${f.fromCents}, ${f.toCents},
        ${f.target.type}, ${f.target.id}, ${tx.json(detail)}, ${status})
      RETURNING id`;
    proposals.push({ id: p!.id as string, key: f.key, status });
  }
  const open = proposals.filter((p) => p.status === "open").length;
  await tx`UPDATE reviews SET proposal_count = ${open}, suppressed_count = ${proposals.length - open} WHERE id = ${reviewId}`;
  await track(tx, c, "checkup.run", { kind, count: open, outcome: result.skippedReason ? "skipped" : "done" });
  await audit(tx, c, "review.run", { type: "review", id: reviewId }, null, { kind, versionNo, open, suppressed: proposals.length - open });
  return { reviewId, versionNo, skippedReason: result.skippedReason, proposals, projectedSurplusCents: result.projectedSurplusCents };
}

