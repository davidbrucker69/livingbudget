import type { Tx } from "@livingbudget/db";
import { categorize, normalizePayee, type Rule } from "@livingbudget/ingest";
import { canAddTransactions, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { badInput, forbidden } from "./errors.js";

// Auto-categorize rules (spec: the user's own rules come first, in order). A person sees them
// in the order they are tried, changes or removes them, moves them up or down, and can run
// them over transactions that have no category yet. Rules never touch a category a person set.

export type Direction = "any" | "out" | "in";

export interface RuleRow {
  id: string;
  position: number;
  categoryId: string;
  category: string;
  payeeContains: string | null;
  direction: Direction;
  /** Size bounds in the direction's terms (positive), or null. */
  minCents: bigint | null;
  maxCents: bigint | null;
  accountId: string | null;
  account: string | null;
}

export interface RuleInput {
  categoryId: string;
  payeeContains?: string | null;
  direction: Direction;
  minCents?: bigint | null;
  maxCents?: bigint | null;
  accountId?: string | null;
}

const may = (c: Caller) => {
  if (!canAddTransactions(c)) throw forbidden("Viewers cannot change rules.");
};

/** Stored amounts are signed (money out negative); the screen shows a direction and sizes. */
export function toStored(d: Direction, min: bigint | null, max: bigint | null): { amountMin: bigint | null; amountMax: bigint | null } {
  if (min !== null && min < 0n) throw badInput("Enter amounts as positive numbers.");
  if (max !== null && max < 0n) throw badInput("Enter amounts as positive numbers.");
  if (min !== null && max !== null && min > max) throw badInput("The smallest amount must not be above the largest.");
  if (d === "any") {
    if (min !== null || max !== null) throw badInput("Pick money in or money out to use amounts.");
    return { amountMin: null, amountMax: null };
  }
  if (d === "out") return { amountMin: max !== null ? -max : null, amountMax: min !== null && min > 0n ? -min : -1n };
  return { amountMin: min !== null && min > 0n ? min : 1n, amountMax: max };
}

export function fromStored(amountMin: bigint | null, amountMax: bigint | null): { direction: Direction; min: bigint | null; max: bigint | null } {
  if (amountMax !== null && amountMax < 0n) return { direction: "out", min: amountMax === -1n ? null : -amountMax, max: amountMin !== null ? -amountMin : null };
  if (amountMin !== null && amountMin > 0n) return { direction: "in", min: amountMin === 1n ? null : amountMin, max: amountMax };
  // Rules made some other way (a range across zero) read as "any" with no sizes shown.
  return { direction: "any", min: null, max: null };
}

export async function listRules(tx: Tx): Promise<RuleRow[]> {
  const rows = await tx`SELECT r.id, r.position, r.category_id, c.name AS category, r.payee_contains, r.amount_min_cents, r.amount_max_cents, r.account_id, a.name AS account
    FROM categorization_rules r JOIN categories c ON c.id = r.category_id LEFT JOIN accounts a ON a.id = r.account_id
    WHERE r.active ORDER BY r.position, r.id`;
  return rows.map((r) => {
    const s = fromStored((r.amount_min_cents as bigint | null) ?? null, (r.amount_max_cents as bigint | null) ?? null);
    return {
      id: r.id as string,
      position: Number(r.position),
      categoryId: r.category_id as string,
      category: r.category as string,
      payeeContains: (r.payee_contains as string | null) ?? null,
      direction: s.direction,
      minCents: s.min,
      maxCents: s.max,
      accountId: (r.account_id as string | null) ?? null,
      account: (r.account as string | null) ?? null,
    };
  });
}

async function clean(tx: Tx, input: RuleInput) {
  if (!["any", "out", "in"].includes(input.direction)) throw badInput("Pick money in, money out or either.");
  const [cat] = await tx`SELECT id FROM categories WHERE id = ${input.categoryId} AND active`;
  if (!cat) throw badInput("Pick a category.");
  const accountId = input.accountId || null;
  if (accountId) {
    const [a] = await tx`SELECT id FROM accounts WHERE id = ${accountId} AND active`;
    if (!a) throw badInput("Pick an account.");
  }
  const payee = input.payeeContains?.trim() ? normalizePayee(input.payeeContains).slice(0, 200) : null;
  if (input.payeeContains?.trim() && !payee) throw badInput("Use letters or numbers in the payee words.");
  const { amountMin, amountMax } = toStored(input.direction, input.minCents ?? null, input.maxCents ?? null);
  if (!payee && amountMin === null && amountMax === null && !accountId) throw badInput("Give the rule something to match: payee words, an amount or an account.");
  return { categoryId: input.categoryId, payee, amountMin, amountMax, accountId };
}

export async function addRule(tx: Tx, c: Caller, input: RuleInput): Promise<string> {
  may(c);
  const v = await clean(tx, input);
  const [pos] = await tx`SELECT coalesce(max(position), 0) + 1 AS p FROM categorization_rules`;
  const [r] = await tx`INSERT INTO categorization_rules (tenant_id, category_id, payee_contains, amount_min_cents, amount_max_cents, account_id, position)
    VALUES (${c.tenantId}, ${v.categoryId}, ${v.payee}, ${v.amountMin}, ${v.amountMax}, ${v.accountId}, ${pos!.p as number}) RETURNING id`;
  const id = r!.id as string;
  await audit(tx, c, "rule.create", { type: "rule", id }, null, { categoryId: v.categoryId, payee: v.payee });
  return id;
}

export async function updateRule(tx: Tx, c: Caller, id: string, input: RuleInput): Promise<void> {
  may(c);
  const v = await clean(tx, input);
  const [before] = await tx`SELECT category_id, payee_contains FROM categorization_rules WHERE id = ${id} AND active`;
  if (!before) throw badInput("That rule was not found.");
  await tx`UPDATE categorization_rules SET category_id = ${v.categoryId}, payee_contains = ${v.payee}, amount_min_cents = ${v.amountMin},
      amount_max_cents = ${v.amountMax}, account_id = ${v.accountId} WHERE id = ${id}`;
  await audit(tx, c, "rule.update", { type: "rule", id }, { categoryId: before.category_id, payee: before.payee_contains }, { categoryId: v.categoryId, payee: v.payee });
}

/** Remove a rule. Transactions it already categorized keep their category. */
export async function removeRule(tx: Tx, c: Caller, id: string): Promise<void> {
  may(c);
  const [r] = await tx`UPDATE categorization_rules SET active = false WHERE id = ${id} AND active RETURNING id`;
  if (!r) throw badInput("That rule was not found.");
  await audit(tx, c, "rule.remove", { type: "rule", id }, { active: true }, { active: false });
}

/** Move a rule one place earlier or later in the order rules are tried. */
export async function moveRule(tx: Tx, c: Caller, id: string, dir: "up" | "down"): Promise<void> {
  may(c);
  const list = await tx`SELECT id FROM categorization_rules WHERE active ORDER BY position, id`;
  const i = list.findIndex((r) => r.id === id);
  if (i < 0) throw badInput("That rule was not found.");
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return;
  const ids = list.map((r) => r.id as string);
  [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  // Renumber 1..n so the order is plain and ties never decide.
  for (let k = 0; k < ids.length; k++) await tx`UPDATE categorization_rules SET position = ${k + 1} WHERE id = ${ids[k]!}`;
}

async function storedRules(tx: Tx): Promise<Rule[]> {
  return (await tx`SELECT category_id, payee_contains, amount_min_cents, amount_max_cents, account_id FROM categorization_rules WHERE active ORDER BY position, id`).map((r) => ({
    categoryId: r.category_id as string,
    payeeContains: (r.payee_contains as string | null) ?? null,
    amountMinCents: (r.amount_min_cents as bigint | null) ?? null,
    amountMaxCents: (r.amount_max_cents as bigint | null) ?? null,
    accountId: (r.account_id as string | null) ?? null,
  }));
}

/** Uncategorized transactions (not transfers) and the rule category each would get. */
async function matches(tx: Tx): Promise<Map<string, string[]>> {
  const rules = await storedRules(tx);
  const out = new Map<string, string[]>();
  if (!rules.length) return out;
  const rows = await tx`SELECT id, payee, amount_cents, account_id FROM transactions WHERE category_id IS NULL AND NOT transfer ORDER BY posted_date, id LIMIT 50000`;
  for (const t of rows) {
    // Only the person's rules here: the file and merchant steps ran when it came in.
    const r = categorize({ payee: t.payee as string, amountCents: t.amount_cents as bigint, accountId: t.account_id as string, fileCategory: null }, rules, []);
    if (r.via === "rule" && r.categoryId) out.set(r.categoryId, [...(out.get(r.categoryId) ?? []), t.id as string]);
  }
  return out;
}

/** How many uncategorized transactions the rules would categorize now. */
export async function pendingRuleMatches(tx: Tx): Promise<number> {
  let n = 0;
  for (const ids of (await matches(tx)).values()) n += ids.length;
  return n;
}

/** Run the rules over transactions with no category. Returns how many got one. */
export async function applyRules(tx: Tx, c: Caller): Promise<number> {
  may(c);
  let n = 0;
  for (const [categoryId, ids] of await matches(tx)) {
    for (let i = 0; i < ids.length; i += 5000) {
      const r = await tx`UPDATE transactions SET category_id = ${categoryId} WHERE category_id IS NULL AND id IN ${tx(ids.slice(i, i + 5000))}`;
      n += r.count;
    }
  }
  await audit(tx, c, "rule.apply", { type: "tenant", id: c.tenantId }, null, { categorized: n });
  return n;
}
