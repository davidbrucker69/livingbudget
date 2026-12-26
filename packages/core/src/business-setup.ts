import type { Tx } from "@livingbudget/db";
import { atHigherPrice, business, FREQUENCIES, priceRiseForMargin, priceRiseToCover, realityCheck, type ForecastMonth, type Frequency, type RealityResult } from "@livingbudget/engine";
import { requireEdit, requireFeature, type Caller } from "./access.js";
import { myNoticePrefs, setNoticePref } from "./alerts.js";
import { audit, track } from "./audit.js";
import { isFrequency } from "./bills.js";
import { booksPeriod, createBusinessBudget, ensureCompany } from "./business.js";
import {
  businessForecast,
  businessTotals,
  lowPoint,
  monthlyOf,
  PAY_DAYS,
  paymentOf,
  PAYROLL_FREQUENCIES,
  paymentsPerYear,
  soonerThan,
  TAX_FREQUENCIES,
  type BusinessNumbers,
  type BusinessTotals,
  type TaxFrequency,
} from "./business-cash.js";
import { EXTRA_CATEGORY } from "./debts.js";
import { badInput, notFound } from "./errors.js";
import { cashOnHand, FORECAST_MONTHS, FREE_FORECAST_MONTHS, setCashOnHand } from "./forecast.js";
import { setScheduledCheckups } from "./schedule.js";
import { checkAmount, writeVersionIfMoved } from "./plans.js";
import {
  big,
  cents,
  checkRunDay,
  cleanChanges,
  cleanDebts,
  cleanGoals,
  gone,
  isDate,
  moveGoal,
  noTwice,
  paceGoals,
  refs,
  rows,
  sharedAnswers,
  staleChoice,
  title,
  writeChanges,
  writeDebts,
  writeGoals,
  type SharedAnswers,
} from "./setup-shared.js";
import { budgetYearFor } from "./setup-wizard.js";

// The guided setup for a business. It works as the household one does: a private draft, one step
// at a time, nothing written until the person finishes, and every amount one they typed, one
// from their own books, or the engine's option they picked.

export const BUSINESS_SITUATIONS = ["start", "short", "debt", "behind", "seasonal", "growing", "pricing"] as const;
export type BusinessSituation = (typeof BUSINESS_SITUATIONS)[number];
export const BUSINESS_STEPS = ["situation", "goals", "books", "sales", "crew", "overhead", "owner", "cash", "debts", "changes", "check", "settings", "review"] as const;
export type BusinessStep = (typeof BUSINESS_STEPS)[number];

/** Suggested names only. The owner keeps, renames or removes each one and types every amount. */
export const STARTER_OVERHEAD: readonly { name: string; kind: business.OverheadKind; flexible: boolean }[] = [
  { name: "Rent", kind: "expense", flexible: false },
  { name: "Utilities", kind: "expense", flexible: false },
  { name: "Business insurance", kind: "expense", flexible: false },
  { name: "Software", kind: "expense", flexible: true },
  { name: "Phone and internet", kind: "expense", flexible: false },
  { name: "Accounting", kind: "expense", flexible: false },
  { name: "Marketing", kind: "expense", flexible: true },
  { name: "Office wages", kind: "wage", flexible: false },
  { name: "Vehicles", kind: "equipment", flexible: false },
];

export interface SetupDivision { ref: string | null; name: string; sales: string; materials: string; subs: string }
export interface SetupCrew { ref: string | null; name: string; payType: "hourly" | "salary"; count: number; /** A year, for each person. Hourly pay only. */ hours: number; /** Cents an hour, or cents a year. */ rate: string }
export interface SetupOverhead { ref: string | null; name: string; kind: business.OverheadKind; /** Each payment. */ amount: string; frequency: string; /** Blank: spread evenly over the year. */ nextOn: string; flexible: boolean; /** Books accounts this line reads from. */ accounts: string[] }

export interface BusinessAnswers extends SharedAnswers {
  situations: BusinessSituation[];
  /** The company this run is for; null until it exists. */
  entity: string | null;
  company: string;
  /** The books this run was filled from, when it was. */
  booksFrom: { from: string; to: string } | null;
  divisions: SetupDivision[];
  /** For the year, across all work. */
  jobEquipment: string;
  rentals: string;
  season: "even" | "months";
  /** Sales in a normal year, January to December. Only the proportions are used. */
  months: string[];
  crew: SetupCrew[];
  /** Payroll taxes and insurance on top of wages, a percent as typed. */
  burden: string;
  crewFollows: boolean;
  payrollFrequency: string;
  payrollNext: string;
  overhead: SetupOverhead[];
  /** Null amount until the owner answers; zero only after they say so twice. */
  owner: { ref: string | null; amount: string | null; frequency: string; nextOn: string; onPayroll: boolean; accounts: string[] };
  targetMargin: string;
  cash: string | null;
  customerDays: number;
  vendorDays: number;
  receivable: string;
  payable: string;
  tax: { amount: string; frequency: string; nextOn: string };
  keepAnyway: boolean;
  checkups: boolean;
  runDay: number;
  reminders: boolean;
  had: { goals: string[]; debts: string[]; changes: string[]; divisions: string[]; crew: string[]; overhead: string[] };
}

export const emptyBusinessAnswers = (): BusinessAnswers => ({
  situations: [],
  entity: null,
  company: "",
  booksFrom: null,
  goals: [],
  divisions: [],
  jobEquipment: "0",
  rentals: "0",
  season: "even",
  months: Array.from({ length: 12 }, () => ""),
  crew: [],
  burden: "",
  crewFollows: false,
  payrollFrequency: "biweekly",
  payrollNext: "",
  overhead: [],
  owner: { ref: null, amount: null, frequency: "monthly", nextOn: "", onPayroll: false, accounts: [] },
  targetMargin: "",
  cash: null,
  customerDays: 0,
  vendorDays: 0,
  receivable: "0",
  payable: "0",
  tax: { amount: "0", frequency: "federal", nextOn: "" },
  debts: [],
  order: "smallest",
  extra: "0",
  changes: [],
  keepAnyway: false,
  checkups: true,
  runDay: 5,
  reminders: true,
  had: { goals: [], debts: [], changes: [], divisions: [], crew: [], overhead: [] },
});

/** "What is changing" shows for a business that is starting or growing, or already listed something. */
export const businessStepsFor = (a: BusinessAnswers): BusinessStep[] =>
  BUSINESS_STEPS.filter((s) => s !== "changes" || a.situations.includes("growing") || a.situations.includes("start") || a.changes.length > 0);

function percent(v: string, max: number, message: string): string {
  const t = v.trim().replace(/\s*%$/, "");
  if (!t) return "";
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || Number(t) >= max) throw badInput(message);
  return t;
}
const optional = (v: string, message: string) => String(cents(v || "0", message));
const dateOrBlank = (v: string, message: string) => {
  if (v && !isDate(v)) throw badInput(message);
  return v;
};

/** Check one step's answers and return them clean. Every step is checked again at the end. */
export function cleanBusinessStep(step: BusinessStep, a: BusinessAnswers, today: string): BusinessAnswers {
  const out = { ...a };
  if (step === "situation") {
    out.situations = BUSINESS_SITUATIONS.filter((s) => a.situations.includes(s));
    if (!out.situations.length) throw badInput("Pick at least one, so we ask the right questions.");
    out.company = a.company.trim();
    if (out.company.length < 1 || out.company.length > 120) throw badInput("Enter the name of your company.");
  } else if (step === "goals") {
    out.goals = cleanGoals(a.goals, today);
  } else if (step === "sales") {
    out.divisions = rows(a.divisions).map((d) => {
      const name = title(d.name, "each kind of work");
      cents(d.sales, `Enter the sales you plan for ${name} for the year.`, 1n);
      return { ...d, name, materials: optional(d.materials, `Enter the materials for ${name}, or leave it blank.`), subs: optional(d.subs, `Enter the subcontractors for ${name}, or leave it blank.`) };
    });
    if (!out.divisions.length) throw badInput("Add at least one kind of work or thing you sell. Everything else in the plan is measured against it.");
    noTwice(out.divisions.map((d) => d.name));
    checkAmount(out.divisions.reduce((t, d) => t + big(d.sales), 0n));
    out.jobEquipment = optional(a.jobEquipment, "Enter the equipment and fuel for jobs, or leave it blank.");
    out.rentals = optional(a.rentals, "Enter the rentals for jobs, or leave it blank.");
    if (a.season === "months") {
      if (a.months.length !== 12) throw badInput("Enter an amount for each month, or 0.");
      out.months = a.months.map((m) => optional(m, "Enter each month's sales as an amount, like 12,000.00."));
      if (out.months.every((m) => m === "0")) throw badInput("Enter what a normal year looks like, month by month, or choose about the same every month.");
    }
  } else if (step === "crew") {
    out.crew = rows(a.crew).map((l) => {
      const name = title(l.name, "each job");
      if (l.payType !== "hourly" && l.payType !== "salary") throw badInput(`Pick how ${name} is paid.`);
      if (!Number.isInteger(l.count) || l.count < 1 || l.count > 999) throw badInput(`Enter how many people work as ${name}.`);
      if (l.payType === "hourly" && (!Number.isInteger(l.hours) || l.hours < 1 || l.hours > 5000)) throw badInput(`Enter the hours a year for each ${name}. Full time all year is 2,080.`);
      const rate = cents(l.rate, `Enter the pay for ${name}.`, 1n);
      if (rate > (l.payType === "hourly" ? 10_000_000n : 10_000_000_000n)) throw badInput(`Check the pay for ${name}. It looks too high.`);
      return { ...l, name, hours: l.payType === "hourly" ? l.hours : 0 };
    });
    noTwice(out.crew.map((l) => l.name));
    out.burden = percent(a.burden, 200, "Enter payroll taxes and insurance as a percent of wages, like 12.5.");
    if (out.crew.length && !(PAYROLL_FREQUENCIES as readonly string[]).includes(a.payrollFrequency)) throw badInput("Pick how often you run payroll.");
    out.payrollNext = dateOrBlank(a.payrollNext, "Pick the next payday.");
  } else if (step === "overhead") {
    out.overhead = rows(a.overhead).map((o) => {
      const name = title(o.name, "each overhead cost");
      if (!["expense", "wage", "equipment"].includes(o.kind)) throw badInput(`Pick a kind for ${name}.`);
      if (!isFrequency(o.frequency)) throw badInput(`Pick how often ${name} is paid.`);
      checkAmount(cents(o.amount, `Enter the amount for ${name}.`, 1n) * paymentsPerYear(o.frequency));
      return { ...o, name, nextOn: dateOrBlank(o.nextOn, `Pick the next due date for ${name}, or leave it blank.`) };
    });
    noTwice([...out.overhead.map((o) => o.name), OWNER_LINE]);
  } else if (step === "owner") {
    if (a.owner.amount === null) throw badInput("Choose an amount for yourself, even a small one.");
    if (!isFrequency(a.owner.frequency)) throw badInput("Pick how often you pay yourself.");
    checkAmount(cents(a.owner.amount, "Enter an amount, like 4,000.00.") * paymentsPerYear(a.owner.frequency));
    out.owner = { ...a.owner, nextOn: dateOrBlank(a.owner.nextOn, "Pick the next day you pay yourself, or leave it blank.") };
    out.targetMargin = percent(a.targetMargin, 100, "Enter the profit you want as a percent of sales, like 10.");
  } else if (step === "cash") {
    if (a.cash !== null && !/^-?\d{1,12}$/.test(a.cash)) throw badInput("Enter the cash you have today, like 8,500.00.");
    for (const d of [a.customerDays, a.vendorDays]) if (!(PAY_DAYS as readonly number[]).includes(d)) throw badInput("Pick how long it takes.");
    out.receivable = optional(a.receivable, "Enter what customers owe you today, or leave it blank.");
    out.payable = optional(a.payable, "Enter what you owe vendors today, or leave it blank.");
    if (!(TAX_FREQUENCIES as readonly string[]).includes(a.tax.frequency)) throw badInput("Pick when you pay income taxes.");
    out.tax = { ...a.tax, amount: optional(a.tax.amount, "Enter each income tax payment, or leave it blank."), nextOn: a.tax.frequency === "federal" ? "" : dateOrBlank(a.tax.nextOn, "Pick the next income tax date.") };
  } else if (step === "debts") {
    Object.assign(out, cleanDebts(a, today));
  } else if (step === "changes") {
    out.changes = cleanChanges(a.changes);
  } else if (step === "settings") {
    checkRunDay(a.runDay);
  }
  // Goals and debts each become their own line.
  noTwice([...out.goals.filter((g) => g.kind === "savings"), ...out.debts].map((x) => x.name).concat(EXTRA_CATEGORY));
  return out;
}

const OWNER_LINE = "Owner pay";

export interface BusinessRun {
  id: string;
  step: BusinessStep;
  answers: BusinessAnswers;
}

const asStep = (v: unknown): BusinessStep => ((BUSINESS_STEPS as readonly string[]).includes(String(v)) ? (v as BusinessStep) : "situation");

export async function openBusinessSetup(tx: Tx, c: Caller): Promise<BusinessRun | null> {
  const [r] = await tx`SELECT id, step, answers FROM setup_runs WHERE user_id = ${c.userId} AND finished_at IS NULL`;
  return r ? { id: r.id as string, step: asStep(r.step), answers: { ...emptyBusinessAnswers(), ...(r.answers as Partial<BusinessAnswers>) } } : null;
}

/**
 * Begin, or go on with the run already begun. A second run starts from the company's latest
 * plan. With several companies, `entityId` picks one; one run covers one company.
 */
export async function startBusinessSetup(tx: Tx, c: Caller, today: string, entityId?: string): Promise<BusinessRun> {
  requireFeature(c, "business_budget");
  requireEdit(c);
  const [t] = await tx`SELECT mode, name FROM tenants`;
  if (t?.mode !== "business") throw notFound("Setup");
  const open = await openBusinessSetup(tx, c);
  if (open) return open;
  const companies = await tx`SELECT id, name FROM legal_entities WHERE active ORDER BY created_at, name`;
  const company = entityId ? companies.find((e) => e.id === entityId) : companies[0];
  if (entityId && !company) throw notFound("That company");
  const answers = await answersFromPlan(tx, c, today, (company?.id as string | undefined) ?? null);
  answers.company = (company?.name as string | undefined) ?? (t.name as string);
  await tx`INSERT INTO setup_runs (tenant_id, user_id, answers) VALUES (${c.tenantId}, ${c.userId}, ${tx.json(answers as never)})
    ON CONFLICT (tenant_id, user_id) WHERE finished_at IS NULL DO NOTHING`;
  await track(tx, c, "setup.started", { mode: "business" });
  return (await openBusinessSetup(tx, c))!;
}

/** Save one step, and go on to the one after it unless told where. */
export async function saveBusinessStep(tx: Tx, c: Caller, step: BusinessStep, patch: Partial<BusinessAnswers>, today: string, to?: BusinessStep): Promise<BusinessRun> {
  requireFeature(c, "business_budget");
  requireEdit(c);
  const run = await openBusinessSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  const { had: _had, entity: _entity, booksFrom: _books, ...rest } = patch;
  // A company that is already there is renamed nowhere here, so its name stays.
  if (run.answers.entity) delete rest.company;
  const answers = cleanBusinessStep(step, { ...run.answers, ...rest }, today);
  if (step !== "check" && step !== "settings") answers.keepAnyway = false;
  const steps = businessStepsFor(answers);
  const next = to ?? steps[steps.indexOf(step) + 1] ?? "review";
  await tx`UPDATE setup_runs SET answers = ${tx.json(answers as never)}, step = ${next} WHERE id = ${run.id}`;
  return { ...run, step: next, answers };
}

/** The company's latest active plan, or null. */
async function latestPlan(tx: Tx, entityId: string): Promise<{ id: string; year: number } | null> {
  const [b] = await tx`SELECT id, budget_year FROM budgets WHERE mode = 'business' AND status = 'active' AND entity_id = ${entityId} ORDER BY budget_year DESC LIMIT 1`;
  return b ? { id: b.id as string, year: Number(b.budget_year) } : null;
}

/** What the plan already holds, as answers; then the books, for whatever is still blank. */
async function answersFromPlan(tx: Tx, c: Caller, today: string, entityId: string | null): Promise<BusinessAnswers> {
  const a: BusinessAnswers = { ...emptyBusinessAnswers(), ...(await sharedAnswers(tx, c, today)), entity: entityId };
  const cash = await cashOnHand(tx);
  if (cash && cash.on === today) a.cash = String(cash.amountCents);
  a.reminders = (await myNoticePrefs(tx, c)).bill_reminders;
  const plan = entityId ? await latestPlan(tx, entityId) : null;
  if (plan) {
    const str = (v: unknown) => String((v as bigint | null) ?? 0n);
    a.divisions = (await tx`SELECT id, name, forecast_sales_cents, materials_cents, subs_cents FROM budget_divisions WHERE budget_id = ${plan.id} AND active ORDER BY position, id`)
      .map((d) => ({ ref: d.id as string, name: d.name as string, sales: str(d.forecast_sales_cents), materials: str(d.materials_cents), subs: str(d.subs_cents) }));
    const [i] = await tx`SELECT job_equipment_cents, rentals_cents, burden_estimate_percent::text AS burden, target_margin_percent::text AS margin FROM business_budget_inputs WHERE budget_id = ${plan.id}`;
    a.jobEquipment = str(i?.job_equipment_cents);
    a.rentals = str(i?.rentals_cents);
    a.burden = plain(i?.burden);
    a.targetMargin = plain(i?.margin);
    a.crew = (await tx`SELECT l.id, r.name, l.pay_type, l.headcount, l.hours_per_person, l.wage_cents, l.salary_cents FROM budget_labor_lines l JOIN labor_roles r ON r.id = l.role_id
      WHERE l.budget_id = ${plan.id} AND l.active ORDER BY l.position, l.id`)
      .map((l) => ({ ref: l.id as string, name: l.name as string, payType: l.pay_type as SetupCrew["payType"], count: Number(l.headcount), hours: Number(l.hours_per_person), rate: str(l.pay_type === "hourly" ? l.wage_cents : l.salary_cents) }));
    const lines = await tx`SELECT l.id, l.name, l.kind, l.amount_cents, l.owner_pay, l.flexible, l.pay_frequency, to_char(l.next_on, 'YYYY-MM-DD') AS next_on,
        coalesce(array_agg(m.account_id::text) FILTER (WHERE m.account_id IS NOT NULL), '{}') AS accounts
      FROM budget_overhead_lines l LEFT JOIN budget_account_maps m ON m.target_id = l.id AND m.active AND m.target = 'overhead_line'
      WHERE l.budget_id = ${plan.id} AND l.active GROUP BY l.id ORDER BY l.position, l.id`;
    for (const l of lines) {
      const frequency = (l.pay_frequency as Frequency | null) ?? "yearly";
      const amount = String(paymentOf(l.amount_cents as bigint, frequency));
      const nextOn = (l.next_on as string | null) ?? "";
      if (l.owner_pay) a.owner = { ref: l.id as string, amount, frequency, nextOn, onPayroll: false, accounts: l.accounts as string[] };
      else a.overhead.push({ ref: l.id as string, name: l.name as string, kind: l.kind as business.OverheadKind, amount, frequency, nextOn, flexible: l.flexible as boolean, accounts: l.accounts as string[] });
    }
    const [w] = await tx`SELECT month_weights::text[] AS weights, customer_days, vendor_days, receivable_cents, payable_cents, to_char(owed_on, 'YYYY-MM-DD') AS owed_on, crew_follows_sales,
        payroll_frequency, to_char(payroll_next_on, 'YYYY-MM-DD') AS payroll_next, owner_on_payroll, tax_cents, tax_frequency, to_char(tax_next_on, 'YYYY-MM-DD') AS tax_next
      FROM business_cash_plans WHERE budget_id = ${plan.id}`;
    if (w) {
      if (w.weights) Object.assign(a, { season: "months", months: w.weights as string[] });
      a.customerDays = Number(w.customer_days);
      a.vendorDays = Number(w.vendor_days);
      a.crewFollows = w.crew_follows_sales as boolean;
      a.payrollFrequency = (w.payroll_frequency as string | null) ?? a.payrollFrequency;
      a.payrollNext = (w.payroll_next as string | null) ?? "";
      a.owner.onPayroll = w.owner_on_payroll as boolean;
      a.tax = { amount: str(w.tax_cents), frequency: (w.tax_frequency as string | null) ?? "federal", nextOn: (w.tax_next as string | null) ?? "" };
      // What is owed moves every day, so only today's figures carry over.
      if (w.owed_on === today) Object.assign(a, { receivable: str(w.receivable_cents), payable: str(w.payable_cents) });
    }
    const [s] = await tx`SELECT live_on, frequency, run_day FROM review_settings WHERE budget_id = ${plan.id}`;
    if (s) {
      a.checkups = s.live_on as boolean;
      if (s.frequency !== "weekly") a.runDay = Number(s.run_day);
    }
  }
  a.had = { goals: refs(a.goals), debts: refs(a.debts), changes: refs(a.changes), divisions: refs(a.divisions), crew: refs(a.crew), overhead: refs(a.overhead) };
  return entityId ? fillFromBooks(tx, a, today) : a;
}

/** "12.50" as "12.5", "10.00" as "10". */
const plain = (v: unknown) => (v ? String(v).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : "");

/** Months with postings in the last 12 full ones, for what the books can fill. */
export async function booksMonths(tx: Tx, entityId: string, today: string): Promise<number> {
  return (await booksPeriod(tx, entityId, business.lastTwelveMonths(today))).monthsWithPostings;
}

/**
 * Fill the parts still blank from the last 12 full months of the books. Default chosen here:
 * with fewer than 12 months loaded nothing is filled, since a part of a year would read as a
 * whole one. What the owner already typed is never replaced.
 */
async function fillFromBooks(tx: Tx, a: BusinessAnswers, today: string): Promise<BusinessAnswers> {
  const range = business.lastTwelveMonths(today);
  const books = await booksPeriod(tx, a.entity!, range);
  if (books.monthsWithPostings < 12) return a;
  const last = business.lastYearOf(books.accounts);
  const out = { ...a };
  const fill = business.fillPlanOf({
    last,
    divisions: a.divisions.map((d, i) => ({ id: String(i), name: d.name, active: true, forecastSalesCents: d.sales })),
    overhead: [],
    maps: [],
    growth: null,
  });
  let used = false;
  const noCosts = a.divisions.every((d) => big(d.materials) + big(d.subs) === 0n);
  if (last.sales > 0n && (!a.divisions.length || noCosts)) {
    used = true;
    out.divisions = a.divisions.length
      ? a.divisions.map((d, i) => ({ ...d, sales: big(d.sales) > 0n ? d.sales : String(fill.divisions[i]!.forecastSalesCents), materials: String(fill.divisions[i]!.materialsCents), subs: String(fill.divisions[i]!.subsCents) }))
      : fill.divisions.map((d) => ({ ref: null, name: d.name, sales: String(d.forecastSalesCents), materials: String(d.materialsCents), subs: String(d.subsCents) }));
    if (big(a.jobEquipment) === 0n) out.jobEquipment = String(fill.jobEquipmentCents);
    if (big(a.rentals) === 0n) out.rentals = String(fill.rentalsCents);
  }
  if (!a.crew.length && fill.fieldLaborCents > 0n) {
    used = true;
    out.crew = [{ ref: null, name: "Crew pay from your books", payType: "salary", count: 1, hours: 0, rate: String(fill.fieldLaborCents) }];
  }
  if (!a.overhead.length && fill.overhead.length) {
    used = true;
    // Two accounts can share a name under different kinds; each line still needs its own.
    const names = new Set([OWNER_LINE.toLowerCase()]);
    out.overhead = fill.overhead.slice(0, 40).map((o) => {
      let name = o.name.slice(0, 60).trim();
      for (let n = 2; names.has(name.toLowerCase()); n++) name = `${o.name.slice(0, 55).trim()} (${n})`;
      names.add(name.toLowerCase());
      return { ref: null, name, kind: o.kind, amount: String(o.amountCents), frequency: "yearly", nextOn: "", flexible: false, accounts: o.accountIds };
    });
  }
  if (a.owner.amount === null && fill.ownerPay && fill.ownerPay.amountCents > 0n) {
    used = true;
    out.owner = { ...a.owner, amount: String(fill.ownerPay.amountCents), frequency: "yearly", accounts: fill.ownerPay.accountIds };
  }
  if (a.season === "even" && a.months.every((m) => !m)) {
    const months = await tx`SELECT extract(month FROM t.month)::int AS m, greatest(-sum(t.net_cents), 0)::bigint AS s FROM ledger_monthly_totals t JOIN ledger_accounts l ON l.id = t.account_id
      WHERE t.entity_id = ${a.entity} AND l.type = 'income' AND t.month >= ${range.from} AND t.month <= ${range.to} GROUP BY 1`;
    // Kept ready for a business that says its sales are seasonal; the pattern is theirs to turn on.
    out.months = Array.from({ length: 12 }, (_, i) => String((months.find((r) => Number(r.m) === i + 1)?.s as bigint | undefined) ?? 0n));
    if (a.situations.includes("seasonal")) out.season = "months";
  }
  if (used) out.booksFrom = { from: range.from, to: range.to };
  return out;
}

/** After books were loaded during setup: fill what is blank from them. Makes the company when it is new. */
export async function setupCompany(tx: Tx, c: Caller): Promise<string> {
  const run = await openBusinessSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  if (run.answers.entity) return run.answers.entity;
  const entity = await ensureCompany(tx, c, run.answers.company);
  await tx`UPDATE setup_runs SET answers = ${tx.json({ ...run.answers, entity } as never)} WHERE id = ${run.id}`;
  return entity;
}
export async function setupFromBooks(tx: Tx, c: Caller, today: string): Promise<{ filled: boolean; months: number }> {
  requireEdit(c);
  const entity = await setupCompany(tx, c);
  const run = (await openBusinessSetup(tx, c))!;
  const answers = await fillFromBooks(tx, run.answers, today);
  await tx`UPDATE setup_runs SET answers = ${tx.json(answers as never)} WHERE id = ${run.id}`;
  return { filled: answers.booksFrom !== null, months: await booksMonths(tx, entity, today) };
}

/** The answers so far in figures. */
export function numbersFromAnswers(a: BusinessAnswers, today: string): BusinessNumbers {
  const timing = (f: string, nextOn: string) => ({ frequency: isFrequency(f) ? f : null, nextOn: nextOn || null });
  const tax = big(a.tax.amount);
  return {
    divisions: a.divisions.map((d) => ({ name: d.name, salesCents: big(d.sales), materialsCents: big(d.materials), subsCents: big(d.subs) })),
    adjustmentCents: 0n,
    equipmentCents: big(a.jobEquipment),
    rentalsCents: big(a.rentals),
    crew: a.crew.map((l) => ({ payType: l.payType, headcount: l.count, hoursPerPerson: l.hours, overtimeHoursPerPerson: 0, wageCents: l.payType === "hourly" ? big(l.rate) : null, salaryCents: l.payType === "salary" ? big(l.rate) : null, bonusCents: 0n })),
    burdenPercent: a.burden || null,
    overhead: a.overhead.map((o) => ({ key: o.name, name: o.name, kind: o.kind, yearCents: big(o.amount) * paymentsPerYear(o.frequency as Frequency), flexible: o.flexible, ...timing(o.frequency, o.nextOn) })),
    owner: { yearCents: big(a.owner.amount) * paymentsPerYear(a.owner.frequency as Frequency), onPayroll: a.owner.onPayroll, ...timing(a.owner.frequency, a.owner.nextOn) },
    tax: { cents: tax, frequency: tax > 0n ? (a.tax.frequency as TaxFrequency) : null, nextOn: a.tax.nextOn || null },
    weights: a.season === "months" ? a.months.map(big) : null,
    customerDays: a.customerDays,
    vendorDays: a.vendorDays,
    receivableCents: big(a.receivable),
    payableCents: big(a.payable),
    owedOn: today,
    crewFollowsSales: a.crewFollows && a.season === "months",
    payroll: timing(a.payrollFrequency, a.payrollNext),
  };
}

export interface BusinessCheck {
  totals: BusinessTotals;
  /** Everything as a monthly average. */
  monthly: { salesCents: bigint; jobCostsCents: bigint; crewCents: bigint; overheadCents: bigint; ownerCents: bigint; taxCents: bigint; debtMinimumsCents: bigint; extraCents: bigint };
  goals: { key: string; name: string; monthlyCents: bigint }[];
  reality: RealityResult;
  /** The price rise that covers the shortage, in tenths of a percent. Null when it fits or there are no sales. */
  riseToFit: bigint | null;
  /** The price rise that reaches the profit they asked for. Null when it is met or not asked. */
  riseToTarget: bigint | null;
  forecast: ForecastMonth[];
  low: { cents: bigint; on: string };
  sooner: { days: number; lowCents: bigint; on: string } | null;
}

/** The picture from the answers so far: the year, whether it fits, and cash by month. */
export function businessCheck(c: Caller, a: BusinessAnswers, today: string): BusinessCheck {
  const numbers = numbersFromAnswers(a, today);
  const t = businessTotals(numbers);
  const paced = paceGoals(a.goals, today);
  const minimums = a.debts.reduce((s, d) => s + big(d.minimum), 0n);
  const extra = big(a.extra);
  const m = {
    salesCents: monthlyOf(t.salesCents),
    jobCostsCents: monthlyOf(t.jobCostsCents),
    crewCents: monthlyOf(t.crewCents),
    overheadCents: t.lines.reduce((s, l) => s + monthlyOf(l.yearCents), 0n),
    ownerCents: monthlyOf(t.ownerCents),
    taxCents: monthlyOf(t.taxCents),
    debtMinimumsCents: minimums,
    extraCents: extra,
  };
  // The owner's pay sits where a household's own money does: it is never offered as a place to trim.
  const reality = realityCheck({
    incomeCents: m.salesCents,
    billsCents: m.jobCostsCents + m.crewCents,
    debtMinimumsCents: minimums,
    spending: t.lines.map((l) => ({ id: l.key, amountCents: monthlyOf(l.yearCents), flexible: l.flexible })),
    personalCents: m.ownerCents,
    otherCents: m.taxCents,
    goals: paced.map(({ g, p }) => ({ id: g.key, remainingCents: p.remainingCents, monthsLeft: p.monthsLeft ?? 1 })),
    extraDebtCents: extra,
  });
  const goals = paced.map(({ g, p }) => ({ key: g.key, name: g.name, monthlyCents: p.monthlyNeededCents ?? 0n, remainingCents: p.remainingCents }));
  const target = a.targetMargin ? business.percentRatio(a.targetMargin) : null;
  const toTarget = target ? priceRiseForMargin(t.salesCents, t.salesCents - t.profitCents, (target.n * 10_000n) / target.d) : null;
  const ahead = c.features.has("payoff_forecast") ? FORECAST_MONTHS : FREE_FORECAST_MONTHS;
  const input = {
    plans: [numbers],
    cashCents: big(a.cash),
    goals: goals.map(({ name, monthlyCents, remainingCents }) => ({ name, monthlyCents, remainingCents })),
    debts: a.debts.map((d, i) => ({ id: String(i), name: d.name, balanceCents: big(d.balance), rateMilliPct: d.rate, minimumCents: big(d.minimum), dueOn: d.dueOn || null })),
    order: a.order,
    extraCents: extra,
    changes: a.changes.map((x) => ({ name: x.name, amountCents: BigInt(x.amount), startsOn: x.startsOn, endsOn: x.endsOn || null, once: x.once })),
  };
  const forecast = businessForecast(input, today, ahead);
  const days = soonerThan(a.customerDays);
  const sooner = days === null ? null : lowPoint(businessForecast({ ...input, plans: [{ ...numbers, customerDays: days }] }, today, ahead));
  return {
    totals: t,
    monthly: m,
    goals: goals.map(({ key, name, monthlyCents }) => ({ key, name, monthlyCents })),
    reality,
    riseToFit: reality.fits ? null : priceRiseToCover(t.salesCents, -reality.leftCents * 12n),
    riseToTarget: toTarget && toTarget > 0n ? toTarget : null,
    forecast,
    low: lowPoint(forecast),
    sooner: sooner ? { days: days!, lowCents: sooner.cents, on: sooner.on } : null,
  };
}

export type BusinessFix = { how: "later" | "smaller"; goal: string } | { how: "extra" } | { how: "trims" } | { how: "prices" } | { how: "target" } | { how: "keep" };

/** Take one of the check's options. The amount is worked out again here, never sent in. */
export async function applyBusinessFix(tx: Tx, c: Caller, fix: BusinessFix, today: string): Promise<void> {
  const run = await openBusinessSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  const a = run.answers;
  const save = (step: BusinessStep, patch: Partial<BusinessAnswers>) => saveBusinessStep(tx, c, step, patch, today, "check");
  if (fix.how === "keep") return void (await save("check", { keepAnyway: true }));
  const check = businessCheck(c, a, today);
  if (fix.how === "prices" || fix.how === "target") {
    // Default chosen here: the same rise on every kind of work, with the same amount of work sold.
    const rise = fix.how === "prices" ? check.riseToFit : check.riseToTarget;
    if (!rise) throw staleChoice();
    return void (await save("sales", { divisions: a.divisions.map((d) => ({ ...d, sales: String(atHigherPrice(big(d.sales), rise)) })) }));
  }
  const { reality } = check;
  if (reality.fits) throw staleChoice();
  if (fix.how === "extra") return void (await save("debts", { extra: String(reality.extraThatFitsCents) }));
  if (fix.how === "trims") {
    if (!reality.trims.length) throw staleChoice();
    return void (await save("overhead", { overhead: a.overhead.map((o) => {
      const t = reality.trims.find((x) => x.id === o.name);
      if (!t) return o;
      // The same share off each payment, rounded down so the trim is never short.
      const amount = (big(o.amount) * t.toCents) / t.fromCents;
      return amount > 0n ? { ...o, amount: String(amount) } : o;
    }) }));
  }
  await save("goals", { goals: moveGoal(a.goals, fix.goal, fix.how, reality, today) });
}

/** Write the whole setup into the company's plan, all or nothing. */
export async function finishBusinessSetup(tx: Tx, c: Caller, today: string): Promise<{ budgetId: string }> {
  requireFeature(c, "business_budget");
  requireEdit(c);
  const run = await openBusinessSetup(tx, c);
  if (!run) throw badInput("Start setup again.");
  let a = run.answers;
  for (const s of businessStepsFor(a)) a = cleanBusinessStep(s, a, today);
  const check = businessCheck(c, a, today);
  if (!check.reality.fits && !a.keepAnyway) throw badInput("This plan spends more than it brings in. Go back to the reality check and pick what to change, or choose to keep it.");

  // The plan to write into: this company's plan for the year, or a new one.
  const year = budgetYearFor(today);
  const entityId = a.entity ?? (await ensureCompany(tx, c, a.company));
  const current = await latestPlan(tx, entityId);
  let budgetId: string;
  if (current && current.year >= year) budgetId = current.id;
  else {
    const [e] = await tx`SELECT name FROM legal_entities WHERE id = ${entityId} AND active`;
    if (!e) throw notFound("That company");
    budgetId = (await createBusinessBudget(tx, c, { entityName: e.name as string, year, divisions: a.divisions.map((d) => ({ name: d.name, salesCents: big(d.sales) })) })).budgetId;
  }

  // Rows of this plan that the answers came from are changed in place, so their history and
  // books accounts stay; rows from an earlier year's plan are written new.
  const mine = async (table: "budget_divisions" | "budget_labor_lines" | "budget_overhead_lines") => new Set((await tx`SELECT id FROM ${tx(table)} WHERE budget_id = ${budgetId} AND active`).map((r) => r.id as string));

  const divisions = await mine("budget_divisions");
  const byName = new Map((await tx`SELECT id, name FROM budget_divisions WHERE budget_id = ${budgetId} AND active`).map((r) => [(r.name as string).toLowerCase(), r.id as string]));
  const keptDivisions = new Set<string>();
  for (const [i, d] of a.divisions.entries()) {
    const id = d.ref && divisions.has(d.ref) ? d.ref : byName.get(d.name.toLowerCase());
    if (id && !keptDivisions.has(id)) {
      keptDivisions.add(id);
      await tx`UPDATE budget_divisions SET name = ${d.name}, position = ${i + 1}, forecast_sales_cents = ${big(d.sales)}, materials_cents = ${big(d.materials)}, subs_cents = ${big(d.subs)}, updated_at = now() WHERE id = ${id}`;
    } else
      await tx`INSERT INTO budget_divisions (tenant_id, budget_id, name, position, forecast_sales_cents, materials_cents, subs_cents)
        VALUES (${c.tenantId}, ${budgetId}, ${d.name}, ${i + 1}, ${big(d.sales)}, ${big(d.materials)}, ${big(d.subs)})`;
  }
  for (const id of divisions) if (!keptDivisions.has(id)) await tx`UPDATE budget_divisions SET active = false, updated_at = now() WHERE id = ${id}`;

  const crew = await mine("budget_labor_lines");
  for (const [i, l] of a.crew.entries()) {
    let [role] = await tx`SELECT id FROM labor_roles WHERE active AND lower(name) = lower(${l.name}) LIMIT 1`;
    if (!role) [role] = await tx`INSERT INTO labor_roles (tenant_id, name) VALUES (${c.tenantId}, ${l.name}) RETURNING id`;
    const v = { wage: l.payType === "hourly" ? big(l.rate) : null, salary: l.payType === "salary" ? big(l.rate) : null };
    if (l.ref && crew.delete(l.ref))
      await tx`UPDATE budget_labor_lines SET role_id = ${role!.id as string}, pay_type = ${l.payType}, headcount = ${l.count}, hours_per_person = ${l.hours}, wage_cents = ${v.wage}, salary_cents = ${v.salary}, position = ${i + 1}, updated_at = now() WHERE id = ${l.ref}`;
    else
      await tx`INSERT INTO budget_labor_lines (tenant_id, budget_id, role_id, pay_type, headcount, hours_per_person, wage_cents, salary_cents, position)
        VALUES (${c.tenantId}, ${budgetId}, ${role!.id as string}, ${l.payType}, ${l.count}, ${l.hours}, ${v.wage}, ${v.salary}, ${i + 1})`;
  }
  for (const id of crew) await tx`UPDATE budget_labor_lines SET active = false, updated_at = now() WHERE id = ${id}`;

  const overhead = await mine("budget_overhead_lines");
  const old = new Map((await tx`SELECT id, amount_cents, pay_frequency FROM budget_overhead_lines WHERE budget_id = ${budgetId} AND active`).map((r) => [r.id as string, r]));
  const [ownerRow] = await tx`SELECT id FROM budget_overhead_lines WHERE budget_id = ${budgetId} AND owner_pay`;
  const owner = { ...a.owner, ref: (ownerRow?.id as string | undefined) ?? null, name: OWNER_LINE, kind: "wage" as const, amount: a.owner.amount!, flexible: false };
  if (ownerRow) await tx`UPDATE budget_overhead_lines SET active = true WHERE id = ${ownerRow.id as string}`;
  const written: { id: string; name: string; accounts: string[] }[] = [];
  for (const [i, o] of [...a.overhead, owner].entries()) {
    const f = o.frequency as Frequency;
    const isOwner = o === owner;
    let id = o.ref && (overhead.delete(o.ref) || isOwner) ? o.ref : null;
    // A yearly amount that did not divide evenly stays to the cent when the payment was not touched.
    const was = id ? old.get(id) : undefined;
    const same = was && was.pay_frequency === f && paymentOf(was.amount_cents as bigint, f) === big(o.amount);
    const year12 = same ? (was.amount_cents as bigint) : big(o.amount) * paymentsPerYear(f);
    if (id) await tx`UPDATE budget_overhead_lines SET name = ${o.name}, kind = ${o.kind}, amount_cents = ${year12}, pay_frequency = ${f}, next_on = ${o.nextOn || null}, flexible = ${o.flexible}, position = ${i + 1}, updated_at = now() WHERE id = ${id}`;
    else {
      const [r] = await tx`INSERT INTO budget_overhead_lines (tenant_id, budget_id, kind, name, amount_cents, owner_pay, position, pay_frequency, next_on, flexible)
        VALUES (${c.tenantId}, ${budgetId}, ${o.kind}, ${o.name}, ${year12}, ${isOwner}, ${i + 1}, ${f}, ${o.nextOn || null}, ${o.flexible}) RETURNING id`;
      id = r!.id as string;
    }
    written.push({ id, name: o.name, accounts: o.accounts });
  }
  for (const id of overhead) {
    if (id === ownerRow?.id) continue;
    await tx`UPDATE budget_overhead_lines SET active = false, updated_at = now() WHERE id = ${id}`;
    await tx`UPDATE budget_account_maps SET active = false WHERE budget_id = ${budgetId} AND target_id = ${id}`;
  }
  // Tie each line to its books accounts, so a checkup compares them instead of proposing the
  // same cost again. An account of the same name counts too. An account feeds one line only.
  const taken = new Set((await tx`SELECT account_id FROM budget_account_maps WHERE budget_id = ${budgetId} AND active AND target = 'overhead_line'`).map((r) => r.account_id as string));
  const accounts = await tx`SELECT id, name FROM ledger_accounts WHERE entity_id = ${entityId} AND active AND type IN ('expense', 'other_expense')`;
  for (const l of written)
    for (const x of accounts) {
      const id = x.id as string;
      if (taken.has(id) || !(l.accounts.includes(id) || (x.name as string).trim().toLowerCase() === l.name.toLowerCase())) continue;
      taken.add(id);
      await tx`INSERT INTO budget_account_maps (tenant_id, budget_id, target, target_id, account_id) VALUES (${c.tenantId}, ${budgetId}, 'overhead_line', ${l.id}, ${id})
        ON CONFLICT (tenant_id, budget_id, target, coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid), account_id) DO UPDATE SET active = true`;
    }

  await tx`UPDATE business_budget_inputs SET job_equipment_cents = ${big(a.jobEquipment)}, rentals_cents = ${big(a.rentals)}, burden_mode = ${a.burden ? "estimate" : null},
      burden_estimate_percent = ${a.burden || null}, overhead_burden_percent = ${a.burden || null}, target_margin_percent = ${a.targetMargin || null} WHERE budget_id = ${budgetId}`;
  const n = numbersFromAnswers(a, today);
  const weights = n.weights ? `{${n.weights.join(",")}}` : null;
  await tx`INSERT INTO business_cash_plans (tenant_id, budget_id, month_weights, customer_days, vendor_days, receivable_cents, payable_cents, owed_on, crew_follows_sales,
      payroll_frequency, payroll_next_on, owner_on_payroll, tax_cents, tax_frequency, tax_next_on, updated_by)
    VALUES (${c.tenantId}, ${budgetId}, ${weights}::text::bigint[], ${n.customerDays}, ${n.vendorDays}, ${n.receivableCents}, ${n.payableCents}, ${today}, ${n.crewFollowsSales},
      ${a.crew.length ? a.payrollFrequency : null}, ${a.payrollNext || null}, ${n.owner.onPayroll}, ${n.tax.cents}, ${n.tax.frequency}, ${n.tax.nextOn}, ${c.userId})
    ON CONFLICT (tenant_id, budget_id) DO UPDATE SET month_weights = EXCLUDED.month_weights, customer_days = EXCLUDED.customer_days, vendor_days = EXCLUDED.vendor_days,
      receivable_cents = EXCLUDED.receivable_cents, payable_cents = EXCLUDED.payable_cents, owed_on = EXCLUDED.owed_on, crew_follows_sales = EXCLUDED.crew_follows_sales,
      payroll_frequency = EXCLUDED.payroll_frequency, payroll_next_on = EXCLUDED.payroll_next_on, owner_on_payroll = EXCLUDED.owner_on_payroll,
      tax_cents = EXCLUDED.tax_cents, tax_frequency = EXCLUDED.tax_frequency, tax_next_on = EXCLUDED.tax_next_on, updated_by = EXCLUDED.updated_by`;
  await writeVersionIfMoved(tx, c, budgetId, "manual_edit", today.slice(0, 7) > `${year}-01` ? today.slice(0, 7) : `${year}-01`);

  // Cash, goals, debts and what is ahead are kept the same way as a household's.
  if (a.cash !== null) await setCashOnHand(tx, c, BigInt(a.cash), today);
  await writeGoals(tx, c, a, today);
  await writeDebts(tx, c, a, today);
  await writeChanges(tx, c, a);
  if (c.features.has("scheduled_reviews")) await setScheduledCheckups(tx, c, budgetId, { on: a.checkups, frequency: "monthly", runDay: a.runDay });
  if (c.features.has("alerts")) await setNoticePref(tx, c, "bill_reminders", a.reminders);

  await tx`UPDATE setup_runs SET finished_at = now(), step = 'review' WHERE id = ${run.id}`;
  await audit(tx, c, "setup.finish", { type: "budget", id: budgetId }, null, { situations: a.situations, fits: check.reality.fits });
  await track(tx, c, "setup.finished", { outcome: check.reality.fits ? "fits" : "kept", mode: "business" });
  return { budgetId };
}
