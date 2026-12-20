import type { Tx } from "@livingbudget/db";
import { addMonths, monthLabel, rangeLabel, type Month } from "@livingbudget/engine";
import type { Cents } from "@livingbudget/money";
import type { Caller } from "./access.js";
import { badInput, notFound } from "./errors.js";
import { budgetMonths, loadBudget, monthDate, personalFigures, versionInForce, type BudgetRow, type Figures } from "./plans.js";

// Read-only data for downloads: the checkup report (PDF) and the spreadsheet and CSV files.
// Every query runs inside the caller's tenant, so row level security decides what is seen.
// Any member may download what they can already see on screen, viewers included.

export interface ExportProposal {
  title: string;
  /** The engine's own reason, the "why" of the change. */
  ruleText: string;
  /** Extra plain words from the model, kept apart from the engine's reason. */
  explanation: string | null;
  kind: string;
  status: string;
  fromCents: Cents | null;
  toCents: Cents | null;
  /** The person's own amount on an edited acceptance. */
  editedToCents: Cents | null;
  decidedOn: string | null;
  hold: boolean;
}

export interface PlanRow {
  label: string;
  /** Category kind (personal) or line kind (business). */
  kind: string;
  /** The plan in force when the checkup ran. Null when the line did not exist then. */
  atCheckupCents: Cents | null;
  /** The plan as it stands now, after the decisions. Null when the line is gone. */
  nowCents: Cents | null;
}

export interface SummaryLine {
  label: string;
  plannedCents: Cents;
  actualCents: Cents;
}

/** The top of the report: most people read only this. */
export interface CheckupSummary {
  /** What planned against actual covers, in words: "Sep to Nov 2026" or "Jan to Jun 2026". */
  period: string | null;
  /** Personal: planned and actual over the months the checkup read. Business: plan for the year and the books so far. */
  lines: SummaryLine[];
  /** Business: the plan line is for the whole year while actual is the months read so far. */
  plannedIsYear: boolean;
  suggested: number;
  accepted: number;
  declined: number;
  open: number;
  /** Accepted changes to money coming in (income, sales), per month or per year. */
  inChangeCents: Cents;
  /** Accepted changes to money going out (spending, savings, overhead). */
  outChangeCents: Cents;
  /** In change less out change: what the decisions did to what is left (personal) or to profit (business). */
  netCents: Cents;
}

export interface CheckupReport {
  workspace: { name: string; mode: string; timezone: string };
  budget: { name: string; year: number; mode: "personal" | "business" };
  review: {
    id: string;
    runAt: Date;
    kind: string;
    /** Personal: the month the checkup looked at. Business: the last month of books read. */
    month: Month | null;
    summary: string | null;
    versionNo: number | null;
  };
  /** "a month" for personal plans, "a year" for business plans. */
  per: "month" | "year";
  plan: { title: string; rows: PlanRow[] }[];
  proposals: ExportProposal[];
  summary: CheckupSummary;
}

const big = (v: unknown): Cents | null => (v === null || v === undefined ? null : BigInt(v as string | number | bigint));

async function proposalsOf(tx: Tx, where: { reviewId?: string; budgetId?: string }): Promise<(ExportProposal & { reviewId: string })[]> {
  const rows = where.reviewId
    ? await tx`SELECT review_id, title, rule_text, model_explanation, kind, status, from_cents, to_cents, edited_to_cents, hold,
        to_char(decided_at, 'YYYY-MM-DD') AS decided_on FROM proposals WHERE review_id = ${where.reviewId} ORDER BY kind DESC, key`
    : await tx`SELECT p.review_id, p.title, p.rule_text, p.model_explanation, p.kind, p.status, p.from_cents, p.to_cents, p.edited_to_cents, p.hold,
        to_char(p.decided_at, 'YYYY-MM-DD') AS decided_on FROM proposals p JOIN reviews r ON r.id = p.review_id
        WHERE p.budget_id = ${where.budgetId!} ORDER BY r.run_at DESC, p.kind DESC, p.key`;
  return rows.map((p) => ({
    reviewId: p.review_id as string,
    title: p.title as string,
    ruleText: p.rule_text as string,
    explanation: (p.model_explanation as string | null) ?? null,
    kind: p.kind as string,
    status: p.status as string,
    fromCents: big(p.from_cents),
    toCents: big(p.to_cents),
    editedToCents: big(p.edited_to_cents),
    decidedOn: (p.decided_on as string | null) ?? null,
    hold: p.hold as boolean,
  }));
}

async function figuresAt(tx: Tx, budgetId: string, versionNo: number | null): Promise<Record<string, unknown> | null> {
  if (versionNo === null) return null;
  const [v] = await tx`SELECT figures FROM budget_versions WHERE budget_id = ${budgetId} AND version_no = ${versionNo}`;
  return v ? (v.figures as Record<string, unknown>) : null;
}

type BusinessFigures = {
  divisions?: Record<string, { name: string; sales: string | null }>;
  overhead?: Record<string, { kind: string; name: string; amount: string | null }>;
  pricingAdjustment?: string | null;
};

/** One checkup, with the plan before and after it and every change it suggested and what became of each. */
export async function checkupReport(tx: Tx, _c: Caller, reviewId: string): Promise<CheckupReport> {
  if (!/^[0-9a-f-]{36}$/i.test(reviewId)) throw notFound("That checkup");
  const [r] = await tx`SELECT id, budget_id, kind, run_at, to_char(books_through, 'YYYY-MM') AS through, summary, params, version_no FROM reviews WHERE id = ${reviewId}`;
  if (!r) throw notFound("That checkup");
  const budget = await loadBudget(tx, r.budget_id as string);
  const [t] = await tx`SELECT name, mode, timezone FROM tenants`;
  const versionNo = r.version_no === null ? null : Number(r.version_no);
  const then = await figuresAt(tx, budget.id, versionNo);
  const params = (r.params ?? {}) as { reviewMonth?: string };
  const month = budget.mode === "personal" ? (params.reviewMonth ?? null) : ((r.through as string | null) ?? null);

  let plan: CheckupReport["plan"];
  let linesAtCheckup: string[] = [];
  if (budget.mode === "personal") {
    const live = await personalFigures(tx, budget.id);
    const pick = month ?? budgetMonths(budget)[0]!;
    const before = ((then as Figures | null) ?? live)[pick] ?? {};
    const after = live[pick] ?? {};
    const cats = await tx`SELECT id, name, kind, active FROM categories ORDER BY name, id`;
    const rows: PlanRow[] = [];
    for (const cat of cats) {
      const id = cat.id as string;
      const a = big(before[id]);
      const b = big(after[id]);
      if (a === null && b === null) continue;
      if (!cat.active && (b ?? 0n) === 0n && (a ?? 0n) === 0n) continue;
      rows.push({ label: cat.name as string, kind: cat.kind as string, atCheckupCents: a, nowCents: b });
    }
    plan = [{ title: `Plan for ${monthLabel(pick)}`, rows }];
  } else {
    const live = await businessLive(tx, budget.id);
    const before = (then as BusinessFigures | null) ?? live;
    linesAtCheckup = Object.keys(before.overhead ?? {});
    const lineRows = (pick: "divisions" | "overhead"): PlanRow[] => {
      const a = before[pick] ?? {};
      const b = live[pick] ?? {};
      const ids = [...new Set([...Object.keys(b), ...Object.keys(a)])];
      return ids.map((id) => {
        const x = (a as Record<string, { name: string; kind?: string; sales?: string | null; amount?: string | null }>)[id];
        const y = (b as Record<string, { name: string; kind?: string; sales?: string | null; amount?: string | null }>)[id];
        const amount = (v: typeof x) => (v ? big(pick === "divisions" ? v.sales : v.amount) ?? 0n : null);
        return { label: (y ?? x)!.name, kind: (y ?? x)!.kind ?? "sales", atCheckupCents: amount(x), nowCents: amount(y) };
      });
    };
    const sales = lineRows("divisions");
    const adjBefore = big(before.pricingAdjustment);
    const adjNow = big(live.pricingAdjustment);
    if ((adjBefore ?? 0n) !== 0n || (adjNow ?? 0n) !== 0n) sales.push({ label: "Pricing adjustment", kind: "sales", atCheckupCents: adjBefore ?? 0n, nowCents: adjNow ?? 0n });
    plan = [
      { title: "Sales for the year", rows: sales },
      { title: "Overhead for the year", rows: lineRows("overhead") },
    ];
  }

  const proposals = (await proposalsOf(tx, { reviewId })).map(({ reviewId: _r, ...p }) => p);
  const totals =
    budget.mode === "personal"
      ? await personalTotals(tx, budget, params as { reviewMonth?: string; engine?: { trailingMonths?: number } })
      : await businessTotals(tx, budget, month, plan, linesAtCheckup);
  return {
    workspace: { name: t!.name as string, mode: t!.mode as string, timezone: t!.timezone as string },
    budget: { name: budget.name, year: budget.budgetYear, mode: budget.mode },
    review: { id: r.id as string, runAt: r.run_at as Date, kind: r.kind as string, month, summary: (r.summary as string | null) ?? null, versionNo },
    per: budget.mode === "personal" ? "month" : "year",
    plan,
    proposals,
    summary: { ...totals, ...decisionTotals(proposals) },
  };
}

/** Kinds whose amounts are money coming in; every other kind with amounts is money going out. */
const MONEY_IN = new Set(["income", "sales"]);

/**
 * Counts and the net effect of the accepted changes: each accepted change moves its line from
 * the engine's from amount to the accepted amount (the person's own amount when they gave one).
 */
export function decisionTotals(ps: readonly ExportProposal[]) {
  let inChange = 0n;
  let outChange = 0n;
  let accepted = 0;
  for (const p of ps) {
    if (p.status !== "accepted" && p.status !== "edited_accepted") continue;
    accepted++;
    if (p.fromCents === null || p.toCents === null) continue;
    const moved = (p.editedToCents ?? p.toCents) - p.fromCents;
    if (MONEY_IN.has(p.kind)) inChange += moved;
    else outChange += moved;
  }
  return {
    suggested: ps.length,
    accepted,
    declined: ps.filter((p) => p.status === "declined").length,
    open: ps.filter((p) => p.status === "open").length,
    inChangeCents: inChange,
    outChangeCents: outChange,
    netCents: inChange - outChange,
  };
}

/**
 * Personal: planned against actual over the months the checkup read (the trailing window
 * before its review month), each month against the plan in force that month, as on screen.
 * Default: months outside the budget year are left out, since they have no plan.
 */
async function personalTotals(tx: Tx, budget: BudgetRow, params: { reviewMonth?: string; engine?: { trailingMonths?: number } }) {
  const empty = { period: null, lines: [], plannedIsYear: false };
  if (!params.reviewMonth) return empty;
  const n = Math.min(12, Math.max(1, Number(params.engine?.trailingMonths ?? 3)));
  const inYear = new Set(budgetMonths(budget));
  const window = Array.from({ length: n }, (_, i) => addMonths(params.reviewMonth!, i - n)).filter((m) => inYear.has(m));
  if (window.length === 0) return empty;
  const cats = await tx`SELECT id, kind FROM categories`;
  const income = new Set(cats.filter((c) => c.kind === "income").map((c) => c.id as string));
  const live = await personalFigures(tx, budget.id);
  let planIn = 0n;
  let planOut = 0n;
  for (const m of window) {
    const plan = ((await versionInForce(tx, budget.id, m))?.figures ?? live)[m] ?? {};
    for (const [id, v] of Object.entries(plan)) {
      if (income.has(id)) planIn += BigInt(v);
      else planOut += BigInt(v);
    }
  }
  const sums = await tx`SELECT category_id, sum(amount_cents)::bigint AS total FROM transactions
    WHERE posted_date >= ${monthDate(window[0]!)} AND posted_date < ${monthDate(addMonths(window.at(-1)!, 1))}
      AND NOT transfer AND NOT pending AND category_id IS NOT NULL
    GROUP BY category_id`;
  let actIn = 0n;
  let actOut = 0n;
  for (const r of sums) {
    if (income.has(r.category_id as string)) actIn += r.total as bigint;
    else actOut -= r.total as bigint;
  }
  return {
    period: rangeLabel(window[0]!, window.at(-1)!),
    lines: [
      { label: "Income", plannedCents: planIn, actualCents: actIn },
      { label: "Spending, bills and savings", plannedCents: planOut, actualCents: actOut },
    ],
    plannedIsYear: false,
  };
}

/**
 * Business: the plan for the year at the checkup against the books from the first month of
 * the year through the last month the checkup read. Sales are the income accounts; overhead
 * is the accounts mapped to the overhead lines the plan had when the checkup ran (a line an
 * accepted change added later is left out, to match the plan it is compared with).
 */
async function businessTotals(tx: Tx, budget: BudgetRow, through: Month | null, plan: CheckupReport["plan"], lineIds: string[]) {
  if (!through) return { period: null, lines: [], plannedIsYear: true };
  const first = budgetMonths(budget)[0]!;
  const range = { from: monthDate(first), to: monthDate(addMonths(through, 1)) };
  const [b] = await tx`SELECT entity_id FROM budgets WHERE id = ${budget.id}`;
  if (!b?.entity_id) return { period: null, lines: [], plannedIsYear: true };
  const [s] = await tx`SELECT coalesce(sum(t.net_cents), 0)::bigint AS n FROM ledger_monthly_totals t JOIN ledger_accounts a ON a.id = t.account_id
    WHERE t.entity_id = ${b!.entity_id as string} AND a.type = 'income' AND t.month >= ${range.from} AND t.month < ${range.to}`;
  const [o] = await tx`SELECT coalesce(sum(t.net_cents), 0)::bigint AS n FROM ledger_monthly_totals t
    WHERE t.month >= ${range.from} AND t.month < ${range.to} AND t.account_id IN (
      SELECT m.account_id FROM budget_account_maps m
      WHERE m.budget_id = ${budget.id} AND m.active AND m.target = 'overhead_line' AND m.target_id = ANY(${lineIds}::uuid[]))`;
  const planned = (i: number) => plan[i]!.rows.reduce((t, r) => t + (r.atCheckupCents ?? 0n), 0n);
  return {
    period: rangeLabel(first, through),
    lines: [
      // The books keep income as credits (negative); shown as a positive amount.
      { label: "Sales", plannedCents: planned(0), actualCents: -(s!.n as bigint) },
      { label: "Overhead", plannedCents: planned(1), actualCents: o!.n as bigint },
    ],
    plannedIsYear: true,
  };
}

async function businessLive(tx: Tx, budgetId: string): Promise<BusinessFigures> {
  const divisions = await tx`SELECT id, name, forecast_sales_cents FROM budget_divisions WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const lines = await tx`SELECT id, kind, name, amount_cents FROM budget_overhead_lines WHERE budget_id = ${budgetId} AND active ORDER BY position, name`;
  const [inputs] = await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${budgetId}`;
  const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    divisions: Object.fromEntries(divisions.map((d) => [d.id as string, { name: d.name as string, sales: str(d.forecast_sales_cents) }])),
    overhead: Object.fromEntries(lines.map((l) => [l.id as string, { kind: l.kind as string, name: l.name as string, amount: str(l.amount_cents) }])),
    pricingAdjustment: str(inputs?.pricing_adjustment_cents),
  };
}

/** The checkups of a budget, newest first, for the list of reports. */
export async function listCheckups(tx: Tx, budgetId: string, limit = 12) {
  const rows = await tx`SELECT r.id, r.run_at, r.kind, r.proposal_count,
      count(p.id) FILTER (WHERE p.status IN ('accepted', 'edited_accepted'))::int AS accepted
    FROM reviews r LEFT JOIN proposals p ON p.review_id = r.id
    WHERE r.budget_id = ${budgetId} GROUP BY r.id ORDER BY r.run_at DESC LIMIT ${limit}`;
  return rows.map((r) => ({ id: r.id as string, runAt: r.run_at as Date, kind: r.kind as string, proposals: Number(r.proposal_count), accepted: Number(r.accepted) }));
}

export interface CheckupLogRow extends ExportProposal {
  runAt: Date;
}

async function checkupLog(tx: Tx, budgetId: string): Promise<CheckupLogRow[]> {
  const runs = new Map((await tx`SELECT id, run_at FROM reviews WHERE budget_id = ${budgetId}`).map((r) => [r.id as string, r.run_at as Date]));
  return (await proposalsOf(tx, { budgetId })).map(({ reviewId, ...p }) => ({ ...p, runAt: runs.get(reviewId)! }));
}

export interface PersonalBudgetExport {
  budget: BudgetRow;
  months: Month[];
  categories: { name: string; kind: string; planned: Cents[]; actual: Cents[] }[];
  checkups: CheckupLogRow[];
}

/**
 * A personal budget for its whole year: the live plan per category and month, what was
 * actually spent or earned each month (same rules as the screen: no transfers, no pending,
 * income counted as earned and spending as spent), and every checkup change.
 */
export async function personalBudgetExport(tx: Tx, _c: Caller, budgetId: string): Promise<PersonalBudgetExport> {
  const budget = await loadBudget(tx, budgetId, "personal");
  const months = budgetMonths(budget);
  const figures = await personalFigures(tx, budgetId);
  const cats = await tx`SELECT id, name, kind, active FROM categories ORDER BY kind, name, id`;
  const sums = await tx`SELECT category_id, to_char(posted_date, 'YYYY-MM') AS m, sum(amount_cents)::bigint AS total FROM transactions
    WHERE posted_date >= ${monthDate(months[0]!)} AND posted_date < ${monthDate(addMonths(months[11]!, 1))}
      AND NOT transfer AND NOT pending AND category_id IS NOT NULL
    GROUP BY category_id, m`;
  const actual = new Map(sums.map((s) => [`${s.category_id}|${s.m}`, s.total as bigint]));
  const categories = [];
  for (const cat of cats) {
    const id = cat.id as string;
    const income = cat.kind === "income";
    const planned = months.map((m) => BigInt(figures[m]?.[id] ?? "0"));
    const act = months.map((m) => {
      const s = actual.get(`${id}|${m}`) ?? 0n;
      return income ? s : -s;
    });
    if (!cat.active && planned.every((v) => v === 0n) && act.every((v) => v === 0n)) continue;
    categories.push({ name: cat.name as string, kind: cat.kind as string, planned, actual: act });
  }
  return { budget, months, categories, checkups: await checkupLog(tx, budgetId) };
}

export interface BusinessPlanExport {
  budget: BudgetRow;
  entity: string | null;
  sales: { name: string; cents: Cents }[];
  pricingAdjustmentCents: Cents;
  overhead: { name: string; kind: string; cents: Cents; accounts: string }[];
  books: { months: Month[]; accounts: { number: string; name: string; type: string; amounts: Cents[] }[] };
  checkups: CheckupLogRow[];
}

/**
 * A business plan: sales by kind of work, overhead lines with the accounts mapped to them,
 * the books read so far (profit and loss by month, for the plan's company and year) and
 * every checkup change.
 */
export async function businessPlanExport(tx: Tx, _c: Caller, budgetId: string): Promise<BusinessPlanExport> {
  const budget = await loadBudget(tx, budgetId, "business");
  const months = budgetMonths(budget);
  const [b] = await tx`SELECT b.entity_id, e.name FROM budgets b LEFT JOIN legal_entities e ON e.id = b.entity_id WHERE b.id = ${budgetId}`;
  const divisions = await tx`SELECT name, forecast_sales_cents FROM budget_divisions WHERE budget_id = ${budgetId} AND active ORDER BY position, id`;
  const [inputs] = await tx`SELECT pricing_adjustment_cents FROM business_budget_inputs WHERE budget_id = ${budgetId}`;
  const lines = await tx`SELECT l.name, l.kind, l.amount_cents, coalesce(string_agg(a.name, ', ' ORDER BY a.name), '') AS accounts
    FROM budget_overhead_lines l LEFT JOIN budget_account_maps m ON m.target_id = l.id AND m.active LEFT JOIN ledger_accounts a ON a.id = m.account_id
    WHERE l.budget_id = ${budgetId} AND l.active GROUP BY l.id ORDER BY l.position, l.name`;
  const accounts: BusinessPlanExport["books"]["accounts"] = [];
  if (b?.entity_id) {
    const totals = await tx`SELECT a.id, a.account_number, a.name, a.type, to_char(t.month, 'YYYY-MM') AS m, t.net_cents
      FROM ledger_monthly_totals t JOIN ledger_accounts a ON a.id = t.account_id
      WHERE t.entity_id = ${b.entity_id as string} AND t.month >= ${monthDate(months[0]!)} AND t.month < ${monthDate(addMonths(months[11]!, 1))}
      ORDER BY a.type, a.account_number, a.name`;
    const byId = new Map<string, (typeof accounts)[number]>();
    for (const row of totals) {
      const id = row.id as string;
      let acct = byId.get(id);
      if (!acct) {
        acct = { number: row.account_number as string, name: row.name as string, type: row.type as string, amounts: months.map(() => 0n) };
        byId.set(id, acct);
        accounts.push(acct);
      }
      // The books keep debits positive, so income is negative there. Shown as a profit and
      // loss reads: income and costs both as positive amounts.
      const net = row.net_cents as bigint;
      const income = acct.type === "income" || acct.type === "other_income";
      acct.amounts[months.indexOf(row.m as string)] = income ? -net : net;
    }
  }
  return {
    budget,
    entity: (b?.name as string | null) ?? null,
    sales: divisions.map((d) => ({ name: d.name as string, cents: big(d.forecast_sales_cents) ?? 0n })),
    pricingAdjustmentCents: big(inputs?.pricing_adjustment_cents) ?? 0n,
    overhead: lines.map((l) => ({ name: l.name as string, kind: l.kind as string, cents: l.amount_cents as bigint, accounts: l.accounts as string })),
    books: { months, accounts },
    checkups: await checkupLog(tx, budgetId),
  };
}

export interface TransactionExportRow {
  date: string;
  payee: string;
  account: string;
  category: string | null;
  amountCents: Cents;
  transfer: boolean;
  oneTime: boolean;
  pending: boolean;
  note: string | null;
}

/** Most months one download may cover, to keep files and queries a sane size. */
export const MAX_EXPORT_MONTHS = 36;

/** Every transaction from the first day of `from` to the last day of `to`, oldest first. */
export async function transactionsExport(tx: Tx, _c: Caller, from: Month, to: Month): Promise<TransactionExportRow[]> {
  if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to) throw badInput("Pick a start month on or before the end month.");
  if (addMonths(from, MAX_EXPORT_MONTHS - 1) < to) throw badInput(`Pick at most ${MAX_EXPORT_MONTHS} months at a time.`);
  const rows = await tx`SELECT to_char(t.posted_date, 'YYYY-MM-DD') AS date, t.payee, a.name AS account, c.name AS category,
      t.amount_cents, t.transfer, t.one_time, t.pending, t.note
    FROM transactions t JOIN accounts a ON a.id = t.account_id LEFT JOIN categories c ON c.id = t.category_id
    WHERE t.posted_date >= ${monthDate(from)} AND t.posted_date < ${monthDate(addMonths(to, 1))}
    ORDER BY t.posted_date, t.id`;
  return rows.map((r) => ({
    date: r.date as string,
    payee: r.payee as string,
    account: r.account as string,
    category: (r.category as string | null) ?? null,
    amountCents: r.amount_cents as bigint,
    transfer: r.transfer as boolean,
    oneTime: r.one_time as boolean,
    pending: r.pending as boolean,
    note: (r.note as string | null) ?? null,
  }));
}
