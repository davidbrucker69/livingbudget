import { asUser, type Sql, type Tx } from "@livingbudget/db";
import type { CategoryKind } from "@livingbudget/engine";
import { canAddTransactions, requireEdit, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { LbError, badInput, forbidden } from "./errors.js";
import { budgetMonths, checkAmount, monthDate } from "./plans.js";

/** The tenants a login belongs to, by name. */
export async function myTenants(sql: Sql, userId: string) {
  return asUser(sql, userId, async (tx) => {
    const rows = await tx`SELECT tenant_id, role FROM user_tenant_memberships WHERE user_id = ${userId} AND active ORDER BY created_at`;
    const out: { tenantId: string; role: string; name: string; mode: string }[] = [];
    for (const r of rows) {
      await tx`SELECT set_config('app.tenant_id', ${r.tenant_id as string}, true)`;
      const [t] = await tx`SELECT name, mode FROM tenants WHERE id = ${r.tenant_id as string}`;
      if (t) out.push({ tenantId: r.tenant_id as string, role: r.role as string, name: t.name as string, mode: t.mode as string });
    }
    return out;
  });
}

const nameOk = (name: string, max: number) => {
  const n = name.trim();
  if (n.length < 1 || n.length > max) throw badInput(`Use a name of 1 to ${max} characters.`);
  return n;
};

export async function createAccount(tx: Tx, c: Caller, input: { name: string; type?: string }) {
  if (!canAddTransactions(c)) throw forbidden();
  const [a] = await tx`INSERT INTO accounts (tenant_id, name, type) VALUES (${c.tenantId}, ${nameOk(input.name, 80)}, ${input.type ?? "checking"}) RETURNING id`;
  await audit(tx, c, "account.create", { type: "account", id: a!.id as string }, null, { name: input.name });
  return a!.id as string;
}

export async function createCategory(tx: Tx, c: Caller, input: { name: string; kind: CategoryKind; flexible?: boolean }) {
  requireFeature(c, "manual_setup");
  requireEdit(c);
  const name = nameOk(input.name, 60);
  const [same] = await tx`SELECT id FROM categories WHERE active AND lower(name) = lower(${name})`;
  if (same) throw new LbError("CONFLICT", `There is already a category named ${name}.`);
  const flexible = input.kind === "variable" && !!input.flexible;
  const [cat] = await tx`INSERT INTO categories (tenant_id, name, kind, flexible) VALUES (${c.tenantId}, ${name}, ${input.kind}, ${flexible}) RETURNING id`;
  await audit(tx, c, "category.create", { type: "category", id: cat!.id as string }, null, { name, kind: input.kind });
  return cat!.id as string;
}

/**
 * A personal budget for a year, as a draft. Each category starts at the amount given for it,
 * the same every month; nothing is filled in with a made up figure.
 */
export async function createPersonalBudget(tx: Tx, c: Caller, input: { year: number; name: string; plans: Record<string, bigint> }) {
  requireFeature(c, "manual_setup");
  requireEdit(c);
  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2200) throw badInput("Pick a year.");
  const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name, created_by)
    VALUES (${c.tenantId}, 'personal', ${input.year}, ${nameOk(input.name, 80)}, ${c.userId}) RETURNING id`;
  const id = b!.id as string;
  const months = budgetMonths({ budgetYear: input.year, fiscalYearStartMonth: 1 });
  for (const [categoryId, cents] of Object.entries(input.plans)) {
    checkAmount(cents);
    for (const m of months) {
      await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents)
        VALUES (${c.tenantId}, ${id}, ${monthDate(m)}, ${categoryId}, ${cents})`;
    }
  }
  await audit(tx, c, "budget.create", { type: "budget", id }, null, { year: input.year, mode: "personal" });
  await track(tx, c, "budget.created", { mode: "personal" });
  return id;
}

/** Lock or unlock a commitment. A lock change is its own audited step. */
export async function setCommitmentLock(tx: Tx, c: Caller, commitmentId: string, locked: boolean) {
  requireFeature(c, "locked_commitments");
  requireEdit(c);
  const [r] = await tx`UPDATE commitments SET locked = ${locked}, locked_by = ${locked ? c.userId : null}, locked_at = ${locked ? new Date() : null}
    WHERE id = ${commitmentId} RETURNING id`;
  if (!r) throw badInput("That commitment was not found.");
  await audit(tx, c, locked ? "commitment.lock" : "commitment.unlock", { type: "commitment", id: commitmentId }, { locked: !locked }, { locked });
}

/** One month of transactions, newest first, with their category names. */
export async function monthTransactions(tx: Tx, month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw badInput("Pick a month.");
  return tx`SELECT t.id, to_char(t.posted_date, 'YYYY-MM-DD') AS date, t.payee, t.amount_cents, t.transfer, t.one_time,
      t.category_id, c.name AS category, a.name AS account, t.account_id, t.source, t.note, t.split_of, t.split_total_cents
    FROM transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.posted_date >= ${month + "-01"}::date AND t.posted_date < (${month + "-01"}::date + interval '1 month')
    ORDER BY t.posted_date DESC, coalesce(t.split_of, t.id), t.split_of NULLS FIRST, t.id`;
}

/**
 * Put a transaction in a category. With `always`, a rule is saved for its payee and every
 * other uncategorized transaction from that payee follows, so the next import needs nothing.
 */
export async function categorizeTransaction(tx: Tx, c: Caller, input: { transactionId: string; categoryId: string | null; always: boolean }) {
  if (!canAddTransactions(c)) throw forbidden("Viewers cannot change transactions.");
  const [t] = await tx`SELECT id, normalized_payee, category_id FROM transactions WHERE id = ${input.transactionId}`;
  if (!t) throw badInput("That transaction was not found.");
  if (input.categoryId) {
    const [cat] = await tx`SELECT id FROM categories WHERE id = ${input.categoryId} AND active`;
    if (!cat) throw badInput("That category was not found.");
  }
  await tx`UPDATE transactions SET category_id = ${input.categoryId} WHERE id = ${input.transactionId}`;
  let moved = 0;
  const payee = t.normalized_payee as string;
  if (input.always && input.categoryId && payee) {
    const [pos] = await tx`SELECT coalesce(max(position), 0) + 1 AS p FROM categorization_rules`;
    await tx`INSERT INTO categorization_rules (tenant_id, category_id, payee_contains, position)
      VALUES (${c.tenantId}, ${input.categoryId}, ${payee}, ${pos!.p as number})`;
    const r = await tx`UPDATE transactions SET category_id = ${input.categoryId} WHERE category_id IS NULL AND normalized_payee = ${payee}`;
    moved = r.count;
  }
  await audit(tx, c, "transaction.categorize", { type: "transaction", id: input.transactionId }, { categoryId: t.category_id }, { categoryId: input.categoryId, always: input.always, moved });
  return { moved };
}

/** Mark a transaction as one time, so it never sets the pace of its category. */
export async function setOneTime(tx: Tx, c: Caller, transactionId: string, oneTime: boolean) {
  if (!canAddTransactions(c)) throw forbidden("Viewers cannot change transactions.");
  await tx`UPDATE transactions SET one_time = ${oneTime} WHERE id = ${transactionId}`;
  await audit(tx, c, "transaction.one_time", { type: "transaction", id: transactionId }, null, { oneTime });
}
