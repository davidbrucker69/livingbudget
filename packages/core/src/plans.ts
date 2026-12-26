import { createHash } from "node:crypto";
import type { Tx } from "@livingbudget/db";
import { addMonths, type Month } from "@livingbudget/engine";
import { Fraction, roundHalfUp, type Cents } from "@livingbudget/money";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { LbError, badInput, notFound } from "./errors.js";

export interface BudgetRow {
  id: string;
  mode: "personal" | "business";
  budgetYear: number;
  fiscalYearStartMonth: number;
  status: "draft" | "active" | "archived";
  name: string;
}

export async function loadBudget(tx: Tx, budgetId: string, mode?: "personal" | "business"): Promise<BudgetRow> {
  const [b] = await tx`SELECT id, mode, budget_year, fiscal_year_start_month, status, name FROM budgets WHERE id = ${budgetId}`;
  if (!b || (mode && b.mode !== mode)) throw notFound("That budget");
  return {
    id: b.id as string,
    mode: b.mode as BudgetRow["mode"],
    budgetYear: Number(b.budget_year),
    fiscalYearStartMonth: Number(b.fiscal_year_start_month),
    status: b.status as BudgetRow["status"],
    name: b.name as string,
  };
}

/** The twelve months of a budget. Gap 11 default: budget_year names the calendar year its first month falls in. */
export function budgetMonths(b: Pick<BudgetRow, "budgetYear" | "fiscalYearStartMonth">): Month[] {
  const first = `${b.budgetYear}-${String(b.fiscalYearStartMonth).padStart(2, "0")}`;
  return Array.from({ length: 12 }, (_, i) => addMonths(first, i));
}

export const monthDate = (m: Month) => `${m}-01`;
export const monthOfDate = (d: string | Date) => (typeof d === "string" ? d.slice(0, 7) : d.toISOString().slice(0, 7));

/** Monthly equivalent of a commitment, rounded half up to the cent once. */
export function monthlyEquivalent(amount: Cents, frequency: string): Cents {
  const per: Record<string, Fraction> = {
    weekly: new Fraction(52n, 12n),
    biweekly: new Fraction(26n, 12n),
    semimonthly: Fraction.of(2n),
    monthly: Fraction.of(1n),
    quarterly: new Fraction(1n, 3n),
    yearly: new Fraction(1n, 12n),
  };
  const f = per[frequency];
  if (!f) throw new RangeError(`Unknown frequency ${frequency}`);
  return roundHalfUp(Fraction.of(amount).mul(f), 1n);
}

/** Locked commitments per category for one month, as monthly equivalents. */
export async function lockedByCategory(tx: Tx, month: Month): Promise<Map<string, Cents>> {
  const start = monthDate(month);
  const end = monthDate(addMonths(month, 1));
  const rows = await tx`SELECT category_id, amount_cents, frequency FROM commitments
    WHERE active AND locked AND starts_on < ${end} AND (ends_on IS NULL OR ends_on >= ${start})`;
  const out = new Map<string, Cents>();
  for (const r of rows) {
    const id = r.category_id as string;
    out.set(id, (out.get(id) ?? 0n) + monthlyEquivalent(r.amount_cents as bigint, r.frequency as string));
  }
  return out;
}

export type Figures = Record<Month, Record<string, string>>;

/** Every month's plan of a personal budget, amounts as strings so the JSON is exact. */
export async function personalFigures(tx: Tx, budgetId: string): Promise<Figures> {
  const rows = await tx`SELECT to_char(month, 'YYYY-MM') AS m, category_id, planned_cents FROM budget_months
    WHERE budget_id = ${budgetId} ORDER BY month, category_id`;
  const out: Figures = {};
  for (const r of rows) (out[r.m as string] ??= {})[r.category_id as string] = (r.planned_cents as bigint).toString();
  return out;
}

/**
 * A business budget's figures: each division's sales and costs, each overhead line, and the
 * pricing adjustment. Amounts as strings.
 */
export async function businessFigures(tx: Tx, budgetId: string): Promise<Record<string, unknown>> {
  const divisions = await tx`SELECT id, name, forecast_sales_cents, materials_cents, subs_cents FROM budget_divisions
    WHERE budget_id = ${budgetId} AND active ORDER BY id`;
  const lines = await tx`SELECT id, kind, name, amount_cents, owner_pay FROM budget_overhead_lines
    WHERE budget_id = ${budgetId} AND active ORDER BY id`;
  const [inputs] = await tx`SELECT pricing_adjustment_cents, job_equipment_cents, rentals_cents, burden_estimate_percent::text AS burden, target_margin_percent::text AS margin
    FROM business_budget_inputs WHERE budget_id = ${budgetId}`;
  const crew = await tx`SELECT l.id, r.name, l.pay_type, l.headcount, l.hours_per_person, l.wage_cents, l.salary_cents FROM budget_labor_lines l JOIN labor_roles r ON r.id = l.role_id
    WHERE l.budget_id = ${budgetId} AND l.active ORDER BY l.id`;
  const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    divisions: Object.fromEntries(divisions.map((d) => [d.id, { name: d.name, sales: str(d.forecast_sales_cents), materials: str(d.materials_cents), subs: str(d.subs_cents) }])),
    overhead: Object.fromEntries(lines.map((l) => [l.id, { kind: l.kind, name: l.name, amount: str(l.amount_cents), ownerPay: l.owner_pay }])),
    pricingAdjustment: str(inputs?.pricing_adjustment_cents),
    // Only when the guided setup filled them in, so a plan without them keeps its version as it is.
    ...(crew.length ? { crew: Object.fromEntries(crew.map((l) => [l.id, { name: l.name, payType: l.pay_type, count: l.headcount, hours: l.hours_per_person, wage: str(l.wage_cents), salary: str(l.salary_cents) }])) } : {}),
    ...Object.fromEntries(([["jobEquipment", inputs?.job_equipment_cents], ["rentals", inputs?.rentals_cents], ["burdenPercent", inputs?.burden], ["targetMarginPercent", inputs?.margin]] as const).flatMap(([k, v]) => (v === null || v === undefined ? [] : [[k, String(v)]]))),
  };
}

/** The figures a version keeps, by the budget's mode. */
export async function figuresOf(tx: Tx, budgetId: string): Promise<Record<string, unknown>> {
  const [b] = await tx`SELECT mode FROM budgets WHERE id = ${budgetId}`;
  return b?.mode === "business" ? businessFigures(tx, budgetId) : personalFigures(tx, budgetId);
}

function canonical(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(",")}}`;
}

export const contentHash = (figures: unknown) => createHash("sha256").update(canonical(figures)).digest("hex");

export type VersionReason = "activation" | "manual_edit" | "accepted_proposal" | "edited_acceptance" | "index_change";

/**
 * Write a dated version only when a figure moved: the content hash differs from the latest
 * version's. Returns the new version number, or null when nothing moved.
 */
export async function writeVersionIfMoved(
  tx: Tx,
  c: Caller,
  budgetId: string,
  reason: VersionReason,
  effectiveOn: Month,
  proposalId: string | null = null,
): Promise<number | null> {
  const figures = await figuresOf(tx, budgetId);
  const hash = contentHash(figures);
  // One writer at a time per budget, so version numbers never collide.
  await tx`SELECT pg_advisory_xact_lock(hashtext(${"lb_version:" + budgetId}))`;
  const [last] = await tx`SELECT version_no, content_hash FROM budget_versions WHERE budget_id = ${budgetId} ORDER BY version_no DESC LIMIT 1`;
  if (last && last.content_hash === hash) return null;
  const no = last ? Number(last.version_no) + 1 : 1;
  await tx`INSERT INTO budget_versions (tenant_id, budget_id, version_no, effective_on, actor_user_id, actor_process, reason, proposal_id, figures, content_hash)
    VALUES (${c.tenantId}, ${budgetId}, ${no}, ${monthDate(effectiveOn)}, ${c.userId}, ${c.userId ? null : (c.process ?? "system")}, ${reason}, ${proposalId}, ${tx.json(figures as never)}, ${hash})`;
  await audit(tx, c, "budget.version", { type: "budget", id: budgetId }, null, { versionNo: no, reason, effectiveOn });
  return no;
}

export async function versionFigures(tx: Tx, budgetId: string, versionNo: number): Promise<Figures | null> {
  const [v] = await tx`SELECT figures FROM budget_versions WHERE budget_id = ${budgetId} AND version_no = ${versionNo}`;
  return v ? (v.figures as Figures) : null;
}

/** The version in force for a month: the latest decision effective by that month. */
export async function versionInForce(tx: Tx, budgetId: string, month: Month): Promise<{ versionNo: number; figures: Figures } | null> {
  const [v] = await tx`SELECT version_no, figures FROM budget_versions
    WHERE budget_id = ${budgetId} AND effective_on <= ${monthDate(month)} ORDER BY version_no DESC LIMIT 1`;
  return v ? { versionNo: Number(v.version_no), figures: v.figures as Figures } : null;
}

const MAX_CENTS = 100_000_000_000n;

export function checkAmount(cents: Cents): void {
  if (typeof cents !== "bigint" || cents < 0n || cents > MAX_CENTS) throw badInput("Enter an amount from $0.00 to $1,000,000,000.00.");
}

/**
 * Write one category's plan from a month to the end of the budget. A month someone edited by
 * hand is left alone and marked for review, unless this is that person's own manual edit.
 * Refuses an amount under the category's locked commitments in any month it writes.
 * "setup" is the person's whole plan from the wizard or the debt plan: it writes every month
 * and does not mark them as edited by hand, so later accepted checkups still carry forward.
 */
export async function applyPlan(
  tx: Tx,
  c: Caller,
  budget: BudgetRow,
  categoryId: string,
  from: Month,
  cents: Cents,
  how: "manual" | "proposal" | "setup",
): Promise<{ written: Month[]; heldForReview: Month[] }> {
  checkAmount(cents);
  const months = budgetMonths(budget).filter((m) => m >= from);
  if (months.length === 0) throw badInput("That month is past the end of this budget.");
  for (const m of months) {
    const lk = (await lockedByCategory(tx, m)).get(categoryId) ?? 0n;
    if (cents < lk) throw new LbError("LOCKED", "That is less than this category's locked commitments. Unlock a commitment first.");
  }
  const existing = await tx`SELECT to_char(month, 'YYYY-MM') AS m, user_edited FROM budget_months
    WHERE budget_id = ${budget.id} AND category_id = ${categoryId}`;
  const edited = new Set(existing.filter((r) => r.user_edited).map((r) => r.m as string));
  const written: Month[] = [];
  const heldForReview: Month[] = [];
  for (const m of months) {
    // Accepting is the person's own decision for the review's month, so that month is written;
    // later months someone edited by hand are held for their review.
    if (how === "proposal" && edited.has(m) && m !== from) {
      heldForReview.push(m);
      await tx`UPDATE budget_months SET needs_review = true, updated_at = now()
        WHERE budget_id = ${budget.id} AND month = ${monthDate(m)} AND category_id = ${categoryId}`;
      continue;
    }
    written.push(m);
    await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents, user_edited, needs_review)
      VALUES (${c.tenantId}, ${budget.id}, ${monthDate(m)}, ${categoryId}, ${cents}, ${how === "manual"}, false)
      ON CONFLICT (tenant_id, budget_id, month, category_id) DO UPDATE
      SET planned_cents = EXCLUDED.planned_cents, user_edited = EXCLUDED.user_edited, needs_review = false, updated_at = now()`;
  }
  return { written, heldForReview };
}

/** A person sets a category's plan from a month on. Writes a version when a figure moved. */
export async function setPlan(tx: Tx, c: Caller, budgetId: string, categoryId: string, from: Month, cents: Cents) {
  requireFeature(c, "manual_setup");
  requireEdit(c);
  const budget = await loadBudget(tx, budgetId, "personal");
  if (budget.status === "archived") throw badInput("An archived budget cannot change.");
  const [cat] = await tx`SELECT id FROM categories WHERE id = ${categoryId} AND active`;
  if (!cat) throw notFound("That category");
  const result = await applyPlan(tx, c, budget, categoryId, from, cents, "manual");
  const versionNo = await writeVersionIfMoved(tx, c, budgetId, "manual_edit", from);
  return { ...result, versionNo };
}

/** Make a draft budget the active one for its year and write its first version. */
export async function activateBudget(tx: Tx, c: Caller, budgetId: string): Promise<number | null> {
  requireEdit(c);
  const budget = await loadBudget(tx, budgetId);
  if (budget.status !== "draft") throw badInput("Only a draft budget can be made active.");
  await tx`UPDATE budgets SET status = 'active', activated_at = now() WHERE id = ${budgetId}`;
  await audit(tx, c, "budget.activate", { type: "budget", id: budgetId }, { status: "draft" }, { status: "active" });
  return writeVersionIfMoved(tx, c, budgetId, "activation", budgetMonths(budget)[0]!);
}

/** The household's active budgets that still have a month from `from` on, soonest year first. */
export async function openBudgets(tx: Tx, from: Month): Promise<BudgetRow[]> {
  const rows = await tx`SELECT id FROM budgets WHERE mode = 'personal' AND status = 'active' ORDER BY budget_year, id`;
  const all = await Promise.all(rows.map((r) => loadBudget(tx, r.id as string, "personal")));
  return all.filter((b) => budgetMonths(b)[11]! >= from);
}

/**
 * Set several categories' plans at once, from a month on, in every active budget that still has
 * months left. Each budget gets one version however many amounts moved.
 */
export async function setPlansFrom(tx: Tx, c: Caller, from: Month, plans: readonly { categoryId: string; cents: Cents }[]): Promise<void> {
  requireEdit(c);
  for (const b of await openBudgets(tx, from)) {
    const first = budgetMonths(b)[0]!;
    const start = from > first ? from : first;
    for (const p of plans) await applyPlan(tx, c, b, p.categoryId, start, p.cents, "setup");
    await writeVersionIfMoved(tx, c, b.id, "manual_edit", start);
  }
}
