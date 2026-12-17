import type { Tx } from "@livingbudget/db";
import { runPersonalRules, type Month } from "@livingbudget/engine";
import { largestRemainderSplit, type Cents } from "@livingbudget/money";
import { requireEdit, requirePerson, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { paramsFromJson, personalEngineInput, planMonthFor } from "./checkup.js";
import { LbError, badInput, notFound } from "./errors.js";
import { applyPlan, checkAmount, loadBudget, lockedByCategory, monthDate, versionFigures, writeVersionIfMoved } from "./plans.js";

interface ProposalRow {
  id: string;
  reviewId: string;
  budgetId: string;
  key: string;
  kind: string;
  status: string;
  fromCents: Cents | null;
  toCents: Cents | null;
  targetType: string;
  targetId: string | null;
  groupName: string | null;
}

async function lockProposal(tx: Tx, id: string): Promise<ProposalRow> {
  const [p] = await tx`SELECT id, review_id, budget_id, key, kind, status, from_cents, to_cents, target_type, target_id, target_detail
    FROM proposals WHERE id = ${id} FOR UPDATE`;
  if (!p) throw notFound("That proposal");
  if (p.status !== "open") throw new LbError("CONFLICT", "That proposal was already decided or replaced.");
  return {
    id: p.id as string,
    reviewId: p.review_id as string,
    budgetId: p.budget_id as string,
    key: p.key as string,
    kind: p.kind as string,
    status: p.status as string,
    fromCents: (p.from_cents as bigint | null) ?? null,
    toCents: (p.to_cents as bigint | null) ?? null,
    targetType: p.target_type as string,
    targetId: (p.target_id as string | null) ?? null,
    groupName: ((p.target_detail as { groupName?: string })?.groupName as string | undefined) ?? null,
  };
}

const stale = () => new LbError("STALE", "The figures changed since this checkup. Run a new checkup.");

async function currentPlan(tx: Tx, budgetId: string, month: Month, categoryId: string): Promise<Cents> {
  const [r] = await tx`SELECT planned_cents FROM budget_months WHERE budget_id = ${budgetId} AND month = ${monthDate(month)} AND category_id = ${categoryId}`;
  return (r?.planned_cents as bigint | undefined) ?? 0n;
}

/**
 * Accept a proposal, as it stands or with the person's own amount. The server re-runs the
 * engine on what the review saw and accepts only a finding with the same key and amounts;
 * the amount written is the engine's, or the edited amount recorded as the person's.
 */
export async function acceptProposal(tx: Tx, c: Caller, proposalId: string, opts: { editedToCents?: Cents } = {}) {
  requirePerson(c);
  requireEdit(c);
  const p = await lockProposal(tx, proposalId);
  if (p.fromCents === null || p.toCents === null) throw badInput("This finding has no amount to accept. Dismiss it instead.");
  const budget = await loadBudget(tx, p.budgetId, "personal");
  const edited = opts.editedToCents;
  if (edited !== undefined) checkAmount(edited);

  // Re-run the engine on the review's stored version and today's transactions.
  const [review] = await tx`SELECT params, version_no FROM reviews WHERE id = ${p.reviewId}`;
  const rp = review!.params as { reviewMonth: Month; engine: Record<string, unknown> };
  const params = paramsFromJson(rp.engine ?? {});
  const figures = review!.version_no ? await versionFigures(tx, p.budgetId, Number(review!.version_no)) : {};
  const input = await personalEngineInput(tx, budget, rp.reviewMonth, params, figures ?? {});
  const again = runPersonalRules(input).findings.find((f) => f.key === p.key);
  if (!again || again.fromCents !== p.fromCents || again.toCents !== p.toCents) throw stale();

  const month = planMonthFor(budget, rp.reviewMonth);
  const amount = edited ?? p.toCents;
  let categoryId: string | null = null;

  if (p.targetType === "category" && p.targetId) {
    // The engine's starting amount is the plan, or the locked total when that is higher.
    const plan = await currentPlan(tx, p.budgetId, month, p.targetId);
    const locked = (await lockedByCategory(tx, month)).get(p.targetId) ?? 0n;
    if ((plan > locked ? plan : locked) !== p.fromCents) throw stale();
    categoryId = p.targetId;
    await applyPlan(tx, c, budget, categoryId, month, amount, "proposal");
  } else if (p.targetType === "new_category" && p.targetId) {
    const name = (p.groupName ?? "New category").slice(0, 60);
    const [same] = await tx`SELECT id FROM categories WHERE active AND lower(name) = lower(${name})`;
    if (same) throw new LbError("CONFLICT", `A category named ${name} already exists. Move these transactions to it instead.`);
    const [cat] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${c.tenantId}, ${name}, 'variable') RETURNING id`;
    categoryId = cat!.id as string;
    await tx`UPDATE transactions SET category_id = ${categoryId} WHERE category_id IS NULL AND normalized_payee = ${p.targetId}`;
    await applyPlan(tx, c, budget, categoryId, month, amount, "proposal");
  } else if (p.targetType === "income") {
    const cats = await tx`SELECT id FROM categories WHERE active AND kind = 'income' ORDER BY id`;
    const plans = await Promise.all(cats.map((r) => currentPlan(tx, p.budgetId, month, r.id as string)));
    if (plans.reduce((a, b) => a + b, 0n) !== p.fromCents) throw stale();
    // Each income category keeps its share of the plan.
    const shares = largestRemainderSplit(amount, plans) ?? plans.map((_, i) => (i === 0 ? amount : 0n));
    for (let i = 0; i < cats.length; i++) await applyPlan(tx, c, budget, cats[i]!.id as string, month, shares[i]!, "proposal");
  } else {
    throw badInput("This kind of finding cannot be accepted here.");
  }

  const status = edited !== undefined && edited !== p.toCents ? "edited_accepted" : "accepted";
  await tx`UPDATE proposals SET status = ${status}, decided_by = ${c.userId}, decided_at = now(),
    edited_to_cents = ${status === "edited_accepted" ? amount : null} WHERE id = ${p.id}`;
  const versionNo = await writeVersionIfMoved(tx, c, p.budgetId, status === "edited_accepted" ? "edited_acceptance" : "accepted_proposal", month, p.id);
  if (versionNo !== null) await tx`UPDATE proposals SET version_no = ${versionNo} WHERE id = ${p.id}`;
  await audit(tx, c, `proposal.${status}`, { type: "proposal", id: p.id }, { status: "open", fromCents: p.fromCents }, {
    status,
    toCents: p.toCents,
    editedToCents: status === "edited_accepted" ? amount : null,
    categoryId,
    versionNo,
  });
  await track(tx, c, "proposal.decided", { kind: p.kind, outcome: status });
  return { status, versionNo, categoryId };
}

/** Decline a proposal. The decline is remembered so the same amount is not proposed again. */
export async function declineProposal(tx: Tx, c: Caller, proposalId: string) {
  requirePerson(c);
  requireEdit(c);
  const p = await lockProposal(tx, proposalId);
  await tx`UPDATE proposals SET status = 'declined', decided_by = ${c.userId}, decided_at = now() WHERE id = ${p.id}`;
  await tx`INSERT INTO decline_memory (tenant_id, budget_id, key, proposal_id, declined_from_cents, declined_to_cents, declined_by)
    VALUES (${c.tenantId}, ${p.budgetId}, ${p.key}, ${p.id}, ${p.fromCents}, ${p.toCents}, ${c.userId})`;
  await audit(tx, c, "proposal.declined", { type: "proposal", id: p.id }, { status: "open" }, { status: "declined" });
  await track(tx, c, "proposal.decided", { kind: p.kind, outcome: "declined" });
  return { status: "declined" as const };
}
