import { Fraction, type Cents, roundHalfUp, ceilTo, floorTo, formatUsd } from "@livingbudget/money";
import type { Finding, Month } from "../types.js";
import { addMonths } from "../months.js";
import { PERSONAL_DEFAULTS, type PersonalParams } from "./params.js";

export type CategoryKind = "income" | "fixed_bill" | "variable" | "savings" | "debt_payment" | "goal";

export interface PersonalCategory {
  id: string;
  name: string;
  kind: CategoryKind;
  /** Planned monthly amount, as a positive magnitude. */
  plannedCents: Cents;
  flexible: boolean;
  /** Lower numbers are trimmed first when balancing. */
  priority: number;
  /** "Monthly bill" categories average over every month of the window. */
  monthlyBill: boolean;
}

/**
 * Monthly totals per category (or per merchant group for uncategorized spending).
 * Amounts are positive magnitudes: spending as a positive outflow, income as a positive inflow.
 * One-time transactions and transfers must already be excluded (see aggregate.ts).
 */
export interface MonthlyActual {
  month: Month;
  categoryId: string | null;
  groupId?: string;
  groupName?: string;
  amountCents: Cents;
  txnCount: number;
}

export interface Commitment {
  id: string;
  categoryId: string;
  name: string;
  /** Monthly equivalent amount. */
  monthlyCents: Cents;
  locked: boolean;
}

export interface PersonalInput {
  /** Month the review runs in; the trailing window is the full months before it. */
  reviewMonth: Month;
  categories: PersonalCategory[];
  actuals: MonthlyActual[];
  commitments: Commitment[];
  params?: Partial<PersonalParams>;
}

export interface PersonalResult {
  findings: Finding[];
  window: { from: Month; to: Month; monthsWithData: number };
  /** Projected monthly surplus as if every finding in this result were accepted. */
  projectedSurplusCents: Cents | null;
  skippedReason: string | null;
}

const pctOf = (p: number) => Fraction.pct(p);
const usd = (c: Cents) => formatUsd(c);
const usdFrac = (f: Fraction) => formatUsd(roundHalfUp(f, 100n));
const OUTFLOW: ReadonlySet<CategoryKind> = new Set(["fixed_bill", "variable", "savings", "debt_payment", "goal"]);
const RULE_CATS: ReadonlySet<CategoryKind> = new Set(["fixed_bill", "variable"]);
const SAVINGS: ReadonlySet<CategoryKind> = new Set(["savings", "goal"]);

function plural(n: number, w: string) {
  return `${n} ${w}${n === 1 ? "" : "s"}`;
}

/** Average over months with postings (or every window month for monthly bills). Null if no postings. */
function pace(rows: MonthlyActual[], windowMonths: Month[], allMonths: boolean): { pace: Fraction; months: number } | null {
  const byMonth = new Map<Month, { amt: Cents; n: number }>();
  for (const r of rows) {
    const cur = byMonth.get(r.month) ?? { amt: 0n, n: 0 };
    cur.amt += r.amountCents;
    cur.n += r.txnCount;
    byMonth.set(r.month, cur);
  }
  const used = allMonths ? windowMonths : windowMonths.filter((m) => (byMonth.get(m)?.n ?? 0) > 0);
  if (used.length === 0) return null;
  if (!allMonths && used.length === 0) return null;
  const total = used.reduce((a, m) => a + (byMonth.get(m)?.amt ?? 0n), 0n);
  if (allMonths && windowMonths.every((m) => (byMonth.get(m)?.n ?? 0) === 0)) return null;
  return { pace: new Fraction(total, BigInt(used.length)), months: used.length };
}

function overLabel(months: number, windowLen: number) {
  return months === windowLen ? `the last ${plural(windowLen, "month")}` : `${months} of the last ${plural(windowLen, "month")}`;
}

/**
 * Personal rules engine (spec §2.2.4). Pure and deterministic: same input, same output, writes nothing.
 */
export function runPersonalRules(input: PersonalInput): PersonalResult {
  const p: PersonalParams = { ...PERSONAL_DEFAULTS, ...input.params };
  const N = p.trailingMonths;
  const windowMonths: Month[] = [];
  for (let i = N; i >= 1; i--) windowMonths.push(addMonths(input.reviewMonth, -i));
  const inWindow = new Set(windowMonths);
  const rows = input.actuals.filter((a) => inWindow.has(a.month));
  const monthsWithData = new Set(rows.filter((r) => r.txnCount > 0).map((r) => r.month)).size;
  const window = { from: windowMonths[0]!, to: windowMonths[windowMonths.length - 1]!, monthsWithData };

  if (monthsWithData < Math.min(p.minDataMonths, N)) {
    return { findings: [], window, projectedSurplusCents: null, skippedReason: `Needs at least ${plural(Math.min(p.minDataMonths, N), "month")} of transactions in the last ${plural(N, "month")}.` };
  }

  const cats = [...input.categories].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const catIds = new Set(cats.map((c) => c.id));
  const lockedByCat = new Map<string, Cents>();
  for (const c of input.commitments) {
    if (c.locked) lockedByCat.set(c.categoryId, (lockedByCat.get(c.categoryId) ?? 0n) + c.monthlyCents);
  }
  const locked = (id: string) => lockedByCat.get(id) ?? 0n;

  const findings: Finding[] = [];
  const over = pctOf(p.overPct);
  const under = pctOf(p.underPct);

  // Category findings: bill spike / over plan (raise) and cut.
  for (const c of cats) {
    if (!RULE_CATS.has(c.kind)) continue;
    const P = c.plannedCents;
    if (P <= 0n) continue; // zero plan: no over/under finding (gap 8 default)
    const pc = pace(rows.filter((r) => r.categoryId === c.id), windowMonths, c.monthlyBill);
    if (!pc) continue; // never cut a category with no spending in the window
    const A = pc.pace;
    const d = A.sub(P);
    const label = overLabel(pc.months, N);
    if (d.gt(0n) && d.div(P).gt(over) && d.gte(p.categoryFloorCents)) {
      const to = roundHalfUp(A, p.categoryUnitCents);
      if (to !== P) {
        findings.push({
          key: `cat:${c.id}`,
          kind: "cat",
          title: `Raise ${c.name}`,
          ruleText: `${c.name} averaged ${usdFrac(A)} a month over ${label} against a plan of ${usd(P)}.`,
          fromCents: P,
          toCents: to,
          target: { type: "category", id: c.id },
          hold: false,
        });
      }
    } else if (d.lt(0n) && d.neg().div(P).gt(under) && d.neg().gte(p.categoryFloorCents)) {
      const lk = locked(c.id);
      let to = roundHalfUp(A, p.categoryUnitCents);
      let lockNote = "";
      if (to < lk) {
        to = lk;
        lockNote = ` It stays at ${usd(lk)} to cover locked commitments.`;
      }
      if (to < P) {
        findings.push({
          key: `cat:${c.id}`,
          kind: "cat",
          title: `Lower ${c.name}`,
          ruleText: `${c.name} averaged ${usdFrac(A)} a month over ${label} against a plan of ${usd(P)}.${lockNote}`,
          fromCents: P,
          toCents: to,
          target: { type: "category", id: c.id },
          hold: false,
        });
      }
    }
  }

  // New / unbudgeted spending, grouped by merchant group (includes forgotten subscriptions).
  const groups = new Map<string, { name: string; rows: MonthlyActual[] }>();
  for (const r of rows) {
    if (r.categoryId !== null && catIds.has(r.categoryId)) continue;
    const gid = r.groupId ?? r.categoryId ?? "uncategorized";
    const g = groups.get(gid) ?? { name: r.groupName ?? "Uncategorized", rows: [] };
    g.rows.push(r);
    groups.set(gid, g);
  }
  for (const gid of [...groups.keys()].sort()) {
    const g = groups.get(gid)!;
    const pc = pace(g.rows, windowMonths, false);
    if (!pc || pc.pace.lt(p.newCategoryFloorCents)) continue;
    const to = roundHalfUp(pc.pace, p.categoryUnitCents);
    if (to <= 0n) continue;
    findings.push({
      key: `new:${gid}`,
      kind: "new",
      title: `Add a category for ${g.name}`,
      ruleText: `${g.name} averaged ${usdFrac(pc.pace)} a month over ${overLabel(pc.months, N)} and is not in the budget.`,
      fromCents: 0n,
      toCents: to,
      target: { type: "new_category", id: gid },
      hold: false,
    });
  }

  // Income finding (all income categories together).
  const incomeCats = cats.filter((c) => c.kind === "income");
  const I = incomeCats.reduce((a, c) => a + c.plannedCents, 0n);
  let incomeAsIf: Cents = I;
  if (incomeCats.length > 0) {
    const ids = new Set(incomeCats.map((c) => c.id));
    const pc = pace(rows.filter((r) => r.categoryId !== null && ids.has(r.categoryId)), windowMonths, false);
    if (pc && I > 0n) {
      const J = pc.pace;
      const diff = J.sub(I).abs();
      if (diff.div(I).gt(pctOf(p.incomePct)) && diff.gte(p.incomeFloorCents)) {
        const to = roundHalfUp(J, p.incomeUnitCents);
        if (to !== I) {
          incomeAsIf = to;
          findings.push({
            key: "income",
            kind: "income",
            title: J.gt(I) ? "Raise planned income" : "Lower planned income",
            ruleText: `Income averaged ${usdFrac(J)} a month over ${overLabel(pc.months, N)} against a plan of ${usd(I)}.`,
            fromCents: I,
            toCents: to,
            target: { type: "income", id: null },
            hold: false,
          });
        }
      }
    }
  }

  // Savings and balance findings, computed as if this review's other findings were accepted (gap 5 default).
  const asIf = new Map<string, Cents>();
  for (const c of cats) if (OUTFLOW.has(c.kind)) asIf.set(c.id, c.plannedCents > locked(c.id) ? c.plannedCents : locked(c.id));
  for (const f of findings) {
    if (f.kind === "cat" && f.target.id) asIf.set(f.target.id, f.toCents!);
    if (f.kind === "new" && f.target.id) asIf.set(`new:${f.target.id}`, f.toCents!);
  }
  const outflow = () => [...asIf.values()].reduce((a, v) => a + v, 0n);
  const surplus = incomeAsIf - outflow();
  let projectedSurplusCents: Cents | null = incomeCats.length > 0 ? surplus : null;

  if (incomeCats.length > 0 && surplus < 0n) {
    let remaining = -surplus;
    const startText = usd(surplus);
    const hasOwn = new Set(findings.filter((f) => f.kind === "cat").map((f) => f.target.id));
    const byPriority = (a: PersonalCategory, b: PersonalCategory) =>
      a.priority - b.priority || Number(asIf.get(b.id)! - asIf.get(a.id)!) || (a.id < b.id ? -1 : 1);

    const flexible = cats.filter((c) => c.kind === "variable" && c.flexible && !hasOwn.has(c.id)).sort(byPriority);
    for (const c of flexible) {
      if (remaining <= 0n) break;
      const amt = asIf.get(c.id)!;
      const capCut = floorTo(Fraction.of(amt).mul(pctOf(p.balancingCapPct)), p.categoryUnitCents);
      const lockRoom = floorTo(amt - locked(c.id), p.categoryUnitCents);
      const maxCut = capCut < lockRoom ? capCut : lockRoom;
      const need = ceilTo(remaining, p.categoryUnitCents);
      const cut = maxCut < need ? maxCut : need;
      if (cut <= 0n) continue;
      const to = amt - cut;
      asIf.set(c.id, to);
      remaining -= cut;
      findings.push({
        key: `balance:${c.id}`,
        kind: "balance",
        title: `Trim ${c.name} to balance the budget`,
        ruleText: `The projected monthly balance is ${startText} after this review's other changes. Trimming ${c.name}, a flexible category, from ${usd(amt)} to ${usd(to)} covers ${usd(cut)} of it.`,
        fromCents: amt,
        toCents: to,
        target: { type: "category", id: c.id },
        hold: false,
      });
    }

    const savingsCats = cats.filter((c) => SAVINGS.has(c.kind)).sort(byPriority);
    const savingsTotal = () => savingsCats.reduce((a, c) => a + asIf.get(c.id)!, 0n);
    const floor =
      p.savingsFloor.kind === "amount"
        ? p.savingsFloor.cents
        : ceilTo(Fraction.of(incomeAsIf).mul(pctOf(p.savingsFloor.pct)), 1n);
    for (const c of savingsCats) {
      if (remaining <= 0n) break;
      const amt = asIf.get(c.id)!;
      const aboveFloor = savingsTotal() - floor;
      const lockRoom = amt - locked(c.id);
      let maxCut = aboveFloor < lockRoom ? aboveFloor : lockRoom;
      maxCut = floorTo(maxCut, p.categoryUnitCents);
      const need = ceilTo(remaining, p.categoryUnitCents);
      const cut = maxCut < need ? maxCut : need;
      if (cut <= 0n) continue;
      const to = amt - cut;
      asIf.set(c.id, to);
      remaining -= cut;
      findings.push({
        key: `savings:${c.id}`,
        kind: "savings",
        title: `Lower ${c.name} to balance the budget`,
        ruleText: `The projected monthly balance is ${startText} after this review's other changes. Lowering ${c.name} from ${usd(amt)} to ${usd(to)} covers ${usd(cut)} of it.`,
        fromCents: amt,
        toCents: to,
        target: { type: "category", id: c.id },
        hold: false,
      });
    }

    projectedSurplusCents = incomeAsIf - outflow();
    if (remaining > 0n) {
      findings.push({
        key: "balance",
        kind: "balance",
        title: "Budget is still short",
        ruleText: `After trimming flexible categories and unlocked savings, the budget is still short by ${usd(remaining)} a month. Locked commitments were not changed.`,
        fromCents: null,
        toCents: null,
        target: { type: "budget", id: null },
        hold: false,
      });
    }
  }

  findings.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { findings, window, projectedSurplusCents, skippedReason: null };
}
