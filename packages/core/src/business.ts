import type { Tx } from "@livingbudget/db";
import { business } from "@livingbudget/engine";
import type { LedgerMonth } from "@livingbudget/ingest";
import { requireEdit, requireFeature, requirePerson, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { LbError, badInput, notFound } from "./errors.js";
import { checkAmount, loadBudget, writeVersionIfMoved, type BudgetRow } from "./plans.js";

// The living business budget: the Werks checkup lifted into the shared engine
// (business.driftRanges and business.driftFromBooks), with this file as its database
// adapter. The engine works out every amount from the books; this file only reads the rows it
// needs, stores proposals and writes the accepted ones, as Werks books-actions.ts did.
// Gap default: the drift reads calendar months of budget_year (as Werks does); a budget with
// another fiscal start month is reviewed on the calendar year until that is built.

type BooksPeriod = business.BooksPeriod;
type DateRange = business.DateRange;
type BudgetLiveSettings = business.BudgetLiveSettings;
type Suggestion = business.Suggestion;

async function entityOf(tx: Tx, budgetId: string): Promise<string> {
  const [b] = await tx`SELECT entity_id FROM budgets WHERE id = ${budgetId}`;
  if (!b?.entity_id) throw notFound("That budget");
  return b.entity_id as string;
}

/** One entity's profit and loss over a date range, from the monthly totals of its books. */
export async function booksPeriod(tx: Tx, entityId: string, range: DateRange): Promise<BooksPeriod> {
  const from = `${range.from.slice(0, 7)}-01`;
  const rows = await tx`SELECT a.id, a.account_number, a.name, a.type, a.subtype, sum(t.net_cents)::bigint AS net
    FROM ledger_monthly_totals t JOIN ledger_accounts a ON a.id = t.account_id
    WHERE t.entity_id = ${entityId} AND t.month >= ${from} AND t.month <= ${range.to}
    GROUP BY a.id, a.account_number, a.name, a.type, a.subtype ORDER BY a.id`;
  const [m] = await tx`SELECT count(DISTINCT month)::int AS n FROM ledger_monthly_totals
    WHERE entity_id = ${entityId} AND month >= ${from} AND month <= ${range.to} AND posting_count > 0`;
  return {
    accounts: rows.map((r) => ({
      accountId: r.id as string,
      number: r.account_number as string,
      name: r.name as string,
      type: r.type as string,
      subtype: (r.subtype as string | null) ?? null,
      netCents: r.net as bigint,
    })),
    monthsWithPostings: Number(m?.n ?? 0),
  };
}

/** The live review settings, or null while the live budget is off. Params carry the window and limits. */
export async function businessLiveSettings(tx: Tx, budgetId: string): Promise<BudgetLiveSettings | null> {
  const [s] = await tx`SELECT live_on, frequency, run_day, notify, params, updated_by, updated_at FROM review_settings WHERE budget_id = ${budgetId}`;
  if (!s || !s.live_on) return null;
  const p = (s.params ?? {}) as Partial<{ forecastMethod: string; trailingMonths: number; forwardMonths: number | null; limits: Partial<business.LiveLimits> }>;
  return {
    liveOn: true,
    frequency: s.frequency as business.LiveFrequency,
    runDay: Number(s.run_day),
    emailOwners: s.notify as boolean,
    forecastMethod: p.forecastMethod === "trailing" ? "trailing" : "last_year_pattern",
    trailingMonths: p.trailingMonths ?? 3,
    forwardMonths: p.forwardMonths === undefined ? null : p.forwardMonths,
    limits: { ...business.LIVE_LIMITS, ...(p.limits ?? {}) },
    turnedOnBy: (s.updated_by as string | null) ?? null,
    updatedAt: s.updated_at ? new Date(s.updated_at as string).toISOString() : null,
  };
}

/** Active overhead lines with the books accounts mapped to each. */
async function overheadLines(tx: Tx, budgetId: string) {
  const lines = await tx`SELECT id, name, kind, amount_cents, owner_pay FROM budget_overhead_lines WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const maps = await tx`SELECT target_id, account_id FROM budget_account_maps WHERE budget_id = ${budgetId} AND active AND target = 'overhead_line'`;
  return lines.map((l) => ({
    id: l.id as string,
    name: l.name as string,
    kind: l.kind as business.OverheadKind,
    plannedCents: l.amount_cents as bigint,
    ownerPay: l.owner_pay as boolean,
    accountIds: maps.filter((m) => m.target_id === l.id).map((m) => m.account_id as string).sort(),
  }));
}

/** The plan's sales for the year: the divisions' sales plus the pricing adjustment (workOutPlan's revenue). */
async function planSales(tx: Tx, budgetId: string): Promise<bigint> {
  const [d] = await tx`SELECT coalesce(sum(forecast_sales_cents), 0)::bigint AS s FROM budget_divisions WHERE budget_id = ${budgetId} AND active`;
  const [i] = await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${budgetId}`;
  return (d!.s as bigint) + ((i?.pricing_adjustment_cents as bigint | null) ?? 0n);
}

/** The drift and its adjustments for a business budget on a day, from the books. Null before a full month. */
export async function businessDrift(tx: Tx, budget: BudgetRow, today: string) {
  const live = await businessLiveSettings(tx, budget.id);
  const ranges = business.driftRanges(budget.budgetYear, today, live);
  if (!ranges) return null;
  const entityId = await entityOf(tx, budget.id);
  const [ytd, priorSame, priorFull, lookBack] = [
    await booksPeriod(tx, entityId, ranges.ytd),
    await booksPeriod(tx, entityId, ranges.priorSame),
    await booksPeriod(tx, entityId, ranges.priorFull),
    ranges.lookBack ? await booksPeriod(tx, entityId, ranges.lookBack) : null,
  ];
  const lines = await overheadLines(tx, budget.id);
  const view = business.driftFromBooks({
    ranges,
    live,
    ytd,
    priorSame,
    priorFull,
    lookBack,
    planSalesCents: await planSales(tx, budget.id),
    overheadLines: lines,
  });
  return { view, live };
}

const KIND: Record<Suggestion["kind"], "sales" | "line" | "new"> = { sales: "sales", overhead_line: "line", new_line: "new" };

/** Werks notDeclined: an adjustment declined before comes back only when its amount moved past the percent. */
function heldByDecline(s: Suggestion, declinedTo: bigint | null, pct: number): boolean {
  if (declinedTo === null) return false;
  const moved = s.toCents > declinedTo ? s.toCents - declinedTo : declinedTo - s.toCents;
  if (declinedTo === 0n) return moved === 0n;
  return moved * 10_000n <= BigInt(Math.round(pct * 100)) * declinedTo;
}

/**
 * Run the business checkup on a day. `today` is the caller's date in the tenant's time zone;
 * the engine never reads the clock.
 */
export async function runBusinessCheckup(tx: Tx, c: Caller, budgetId: string, today: string, opts: { kind?: "manual" | "scheduled"; periodKey?: string } = {}) {
  requireFeature(c, "business_budget");
  if (opts.kind === "scheduled") requireFeature(c, "scheduled_reviews");
  requireEdit(c);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw badInput("Bad date.");
  const budget = await loadBudget(tx, budgetId, "business");
  if (budget.status === "archived") throw badInput("An archived budget has no checkups.");
  const [hasAny] = await tx`SELECT 1 AS x FROM budget_versions WHERE budget_id = ${budgetId} LIMIT 1`;
  const versionNo =
    (await writeVersionIfMoved(tx, c, budgetId, hasAny ? "manual_edit" : "activation", today.slice(0, 7))) ??
    Number((await tx`SELECT max(version_no) AS v FROM budget_versions WHERE budget_id = ${budgetId}`)[0]!.v);

  const drift = await businessDrift(tx, budget, today);
  const pct = drift?.live?.limits.reproposePct ?? business.LIVE_LIMITS.reproposePct;
  const kind = opts.kind ?? "manual";
  const skipped = drift ? null : "The checkup starts after the first full month of the budget year.";
  const [review] = await tx`INSERT INTO reviews (tenant_id, budget_id, kind, period_key, run_by, books_through, model_state, summary, params, version_no)
    VALUES (${c.tenantId}, ${budgetId}, ${kind}, ${kind === "scheduled" ? (opts.periodKey ?? null) : null}, ${c.userId},
      ${drift?.view.through ?? null}, 'skipped', ${skipped}, ${tx.json({ today })}, ${versionNo})
    RETURNING id`;
  const reviewId = review!.id as string;
  await tx`UPDATE proposals SET status = 'replaced' WHERE budget_id = ${budgetId} AND status = 'open'`;

  const proposals: { id: string; key: string; status: "open" | "suppressed" }[] = [];
  for (const s of drift?.view.suggestions ?? []) {
    const [d] = await tx`SELECT declined_to_cents FROM decline_memory WHERE budget_id = ${budgetId} AND key = ${s.key} ORDER BY declined_at DESC, id DESC LIMIT 1`;
    const status = d && heldByDecline(s, (d.declined_to_cents as bigint | null) ?? null, pct) ? "suppressed" : "open";
    const targetType = s.kind === "sales" ? "sales" : s.kind === "overhead_line" ? "overhead_line" : "new_overhead_line";
    const [p] = await tx`INSERT INTO proposals (tenant_id, review_id, budget_id, key, kind, title, rule_text, from_cents, to_cents,
        target_type, target_id, target_detail, status)
      VALUES (${c.tenantId}, ${reviewId}, ${budgetId}, ${s.key}, ${KIND[s.kind]}, ${s.title.slice(0, 200)}, ${s.text.slice(0, 1200)},
        ${s.fromCents < 0n ? 0n : s.fromCents}, ${s.toCents < 0n ? 0n : s.toCents}, ${targetType}, ${s.lineId},
        ${tx.json({ lineKind: s.lineKind, name: s.name, accountIds: s.accountIds })}, ${status})
      RETURNING id`;
    proposals.push({ id: p!.id as string, key: s.key, status });
  }
  const open = proposals.filter((p) => p.status === "open").length;
  await tx`UPDATE reviews SET proposal_count = ${open}, suppressed_count = ${proposals.length - open} WHERE id = ${reviewId}`;
  await track(tx, c, "checkup.run", { kind, count: open, outcome: skipped ? "skipped" : "done", mode: "business" });
  await audit(tx, c, "review.run", { type: "review", id: reviewId }, null, { kind, versionNo, open, suppressed: proposals.length - open });
  return { reviewId, versionNo, skippedReason: skipped, proposals, view: drift?.view ?? null };
}

/**
 * Accept a business proposal. The checkup is re-run on today's rows and books for the
 * review's day; only a suggestion with the same key and amounts is written (Werks
 * applySuggestionTo), as the engine's amount or the person's recorded edit.
 */
export async function acceptBusinessProposal(tx: Tx, c: Caller, proposalId: string, opts: { editedToCents?: bigint } = {}) {
  requirePerson(c);
  requireFeature(c, "business_budget");
  requireEdit(c);
  const [p] = await tx`SELECT id, review_id, budget_id, key, kind, status, from_cents, to_cents FROM proposals WHERE id = ${proposalId} FOR UPDATE`;
  if (!p) throw notFound("That proposal");
  if (p.status !== "open") throw new LbError("CONFLICT", "That proposal was already decided or replaced.");
  const budget = await loadBudget(tx, p.budget_id as string, "business");
  if (opts.editedToCents !== undefined) checkAmount(opts.editedToCents);
  const [review] = await tx`SELECT params FROM reviews WHERE id = ${p.review_id as string}`;
  const today = (review!.params as { today: string }).today;
  const drift = await businessDrift(tx, budget, today);
  const s = drift?.view.suggestions.find((x) => x.key === p.key);
  const clamp = (v: bigint) => (v < 0n ? 0n : v);
  if (!s || clamp(s.fromCents) !== p.from_cents || clamp(s.toCents) !== p.to_cents) {
    throw new LbError("STALE", "The figures changed since this checkup. Run a new checkup.");
  }
  const amount = opts.editedToCents ?? clamp(s.toCents);

  if (s.kind === "sales") {
    const divisions = await tx`SELECT id, forecast_sales_cents FROM budget_divisions WHERE budget_id = ${budget.id} AND active ORDER BY position, id`;
    if (divisions.length === 0) throw badInput("Add a kind of work before changing planned sales.");
    const [i] = await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${budget.id}`;
    const adjustment = (i?.pricing_adjustment_cents as bigint | null) ?? 0n;
    const target = amount - adjustment > 0n ? amount - adjustment : amount;
    const shares = business.allocate(target, divisions.map((d) => (d.forecast_sales_cents as bigint | null) ?? 0n));
    for (const [k, d] of divisions.entries()) {
      await tx`UPDATE budget_divisions SET forecast_sales_cents = ${shares[k] ?? 0n}, updated_at = now() WHERE id = ${d.id as string}`;
    }
  } else if (s.kind === "overhead_line" && s.lineId) {
    await tx`UPDATE budget_overhead_lines SET amount_cents = ${amount}, updated_at = now() WHERE id = ${s.lineId} AND budget_id = ${budget.id}`;
  } else if (s.kind === "new_line" && s.lineKind && s.name) {
    const [line] = await tx`INSERT INTO budget_overhead_lines (tenant_id, budget_id, kind, name, amount_cents)
      VALUES (${c.tenantId}, ${budget.id}, ${s.lineKind}, ${s.name.slice(0, 80)}, ${amount}) RETURNING id`;
    for (const accountId of s.accountIds) {
      await tx`INSERT INTO budget_account_maps (tenant_id, budget_id, target, target_id, account_id)
        VALUES (${c.tenantId}, ${budget.id}, 'overhead_line', ${line!.id as string}, ${accountId}) ON CONFLICT DO NOTHING`;
    }
  } else {
    throw badInput("This kind of finding cannot be accepted here.");
  }

  const status = opts.editedToCents !== undefined && opts.editedToCents !== clamp(s.toCents) ? "edited_accepted" : "accepted";
  await tx`UPDATE proposals SET status = ${status}, decided_by = ${c.userId}, decided_at = now(),
    edited_to_cents = ${status === "edited_accepted" ? amount : null} WHERE id = ${proposalId}`;
  const versionNo = await writeVersionIfMoved(tx, c, budget.id, status === "edited_accepted" ? "edited_acceptance" : "accepted_proposal", today.slice(0, 7), proposalId);
  if (versionNo !== null) await tx`UPDATE proposals SET version_no = ${versionNo} WHERE id = ${proposalId}`;
  await audit(tx, c, `proposal.${status}`, { type: "proposal", id: proposalId }, { status: "open", fromCents: p.from_cents }, {
    status,
    toCents: p.to_cents,
    editedToCents: status === "edited_accepted" ? amount : null,
    versionNo,
  });
  await track(tx, c, "proposal.decided", { kind: p.kind as string, outcome: status, mode: "business" });
  return { status, versionNo };
}

/** A company by name, or a new one. */
export async function ensureCompany(tx: Tx, c: Caller, name: string): Promise<string> {
  requireFeature(c, "business_budget");
  requireEdit(c);
  const entityName = name.trim();
  if (entityName.length < 1 || entityName.length > 120) throw badInput("Name the company.");
  const [e] = await tx`SELECT id FROM legal_entities WHERE active AND lower(name) = lower(${entityName})`;
  if (e) return e.id as string;
  const [count] = await tx`SELECT count(*)::int AS n FROM legal_entities WHERE active`;
  // Gap default: Business covers one company; more than one is Multi-Entity.
  if (Number(count!.n) >= 1) requireFeature(c, "multi_entity");
  const [made] = await tx`INSERT INTO legal_entities (tenant_id, name) VALUES (${c.tenantId}, ${entityName}) RETURNING id`;
  return made!.id as string;
}

/** A business budget for a year: its company (legal entity), the kinds of work with their planned sales, active. */
export async function createBusinessBudget(
  tx: Tx,
  c: Caller,
  input: { entityName: string; year: number; divisions: { name: string; salesCents: bigint }[] },
) {
  requireFeature(c, "business_budget");
  requireEdit(c);
  if (!Number.isInteger(input.year) || input.year < 2000 || input.year > 2200) throw badInput("Pick a year.");
  const divisions = input.divisions.filter((d) => d.name.trim());
  if (divisions.length === 0) throw badInput("Add at least one kind of work.");
  for (const d of divisions) checkAmount(d.salesCents);
  const entityId = await ensureCompany(tx, c, input.entityName);
  const [b] = await tx`INSERT INTO budgets (tenant_id, mode, entity_id, budget_year, name, status, activated_at, created_by)
    VALUES (${c.tenantId}, 'business', ${entityId}, ${input.year}, ${`Plan ${input.year}`}, 'active', now(), ${c.userId}) RETURNING id`;
  const budgetId = b!.id as string;
  await tx`INSERT INTO business_budget_inputs (tenant_id, budget_id) VALUES (${c.tenantId}, ${budgetId})`;
  for (const [i, d] of divisions.entries()) {
    await tx`INSERT INTO budget_divisions (tenant_id, budget_id, name, position, forecast_sales_cents)
      VALUES (${c.tenantId}, ${budgetId}, ${d.name.trim().slice(0, 80)}, ${i + 1}, ${d.salesCents})`;
  }
  await audit(tx, c, "budget.create", { type: "budget", id: budgetId }, null, { year: input.year, mode: "business" });
  await writeVersionIfMoved(tx, c, budgetId, "activation", `${input.year}-01`);
  await track(tx, c, "budget.created", { mode: "business" });
  return { budgetId, entityId };
}

/**
 * Load a profit and loss by month into an entity's books. A month already loaded for an
 * account is replaced by the new file's figure, so a corrected export simply loads again.
 */
export async function importBooks(tx: Tx, c: Caller, input: { entityId: string; fileName: string; format?: "csv" | "xlsx"; months: readonly LedgerMonth[]; rejected: number }) {
  requireFeature(c, "business_budget");
  requireEdit(c);
  const [e] = await tx`SELECT id FROM legal_entities WHERE id = ${input.entityId} AND active`;
  if (!e) throw notFound("That company");
  if (input.months.length === 0) throw badInput("Nothing in this file could be read as a profit and loss by month.");
  const [batch] = await tx`INSERT INTO import_batches (tenant_id, kind, file_name, format, created_by, rows_read, rows_rejected)
    VALUES (${c.tenantId}, 'ledger_totals', ${input.fileName.slice(0, 200)}, ${input.format ?? "csv"}, ${c.userId}, ${input.months.length + input.rejected}, ${input.rejected})
    RETURNING id`;
  const batchId = batch!.id as string;
  const accounts = new Map<string, string>();
  let written = 0;
  for (const m of input.months) {
    const k = `${m.number}|${m.account.toLowerCase()}`;
    let id = accounts.get(k);
    if (!id) {
      const [a] = await tx`INSERT INTO ledger_accounts (tenant_id, entity_id, account_number, name, type)
        VALUES (${c.tenantId}, ${input.entityId}, ${m.number}, ${m.account}, ${m.type})
        ON CONFLICT (tenant_id, entity_id, account_number, lower(name)) DO UPDATE SET type = EXCLUDED.type
        RETURNING id`;
      id = a!.id as string;
      accounts.set(k, id);
    }
    await tx`INSERT INTO ledger_monthly_totals (tenant_id, entity_id, account_id, month, net_cents, import_batch_id)
      VALUES (${c.tenantId}, ${input.entityId}, ${id}, ${m.month}, ${m.netCents}, ${batchId})
      ON CONFLICT (tenant_id, account_id, month) DO UPDATE SET net_cents = EXCLUDED.net_cents, import_batch_id = EXCLUDED.import_batch_id, updated_at = now()`;
    written += 1;
  }
  await tx`UPDATE import_batches SET status = 'confirmed', confirmed_at = now(), rows_added = ${written} WHERE id = ${batchId}`;
  await audit(tx, c, "books.import", { type: "import_batch", id: batchId }, null, { accounts: accounts.size, months: written });
  await track(tx, c, "books.imported", { count: written });
  return { batchId, accounts: accounts.size, months: written };
}
