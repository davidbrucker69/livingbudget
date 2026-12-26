// Free Budget Checkup and Drift Calculator (public tool at /tools/budget-checkup).
// Pure math shared by the browser page and the report API. All amounts are integer cents.

export type ToolMode = "personal" | "business";

export interface LockedLine {
  name: string;
  cents: number;
}
export interface FlexibleLine {
  name: string;
  plannedCents: number;
  actualCents: number;
}
export interface CheckupInput {
  mode: ToolMode;
  incomeCents: number;
  locked: LockedLine[];
  flexible: FlexibleLine[];
}

/** A flexible category counts as drifted when actual is more than 5% away from planned. */
export const DRIFT_THRESHOLD = 0.05;
/** Largest amount accepted on any one line: $100,000,000.00. */
export const MAX_CENTS = 10_000_000_000;
export const MAX_LINES = 30;
export const MAX_NAME = 60;

export interface FlexibleResult extends FlexibleLine {
  /** actual minus planned: positive means over plan. */
  driftCents: number;
  drifted: boolean;
  /** What the next budget proposes for this category. */
  proposedCents: number;
}

export interface CheckupResult {
  mode: ToolMode;
  incomeCents: number;
  locked: LockedLine[];
  flexible: FlexibleResult[];
  lockedTotalCents: number;
  plannedFlexibleCents: number;
  actualFlexibleCents: number;
  /** actual flexible minus planned flexible: positive means over plan. */
  driftCents: number;
  driftStatus: "over" | "under" | "on";
  plannedTotalCents: number;
  actualTotalCents: number;
  /** Income minus locked bills minus actual flexible spending. */
  remainingMarginCents: number;
  /** Income minus locked bills minus proposed flexible spending. */
  proposedMarginCents: number;
  proposedFlexibleCents: number;
  driftedCount: number;
  /** Sum of the absolute drift of the categories that drifted. */
  driftedAmountCents: number;
  verdict: string;
}

/** "$1,234.56" with a leading minus sign for negative amounts. */
export function money(cents: number): string {
  const neg = cents < 0;
  const a = Math.abs(Math.round(cents));
  const whole = Math.floor(a / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = (a % 100).toString().padStart(2, "0");
  return `${neg ? "-" : ""}$${whole}.${frac}`;
}

/** "+$410.00 over plan", "-$410.00 under plan", or "On plan". */
export function driftLabel(driftCents: number): string {
  if (driftCents > 0) return `+${money(driftCents)} over plan`;
  if (driftCents < 0) return `-${money(-driftCents)} under plan`;
  return "On plan";
}

export type Parsed = { ok: true; cents: number } | { ok: false; error: string };

/** Read a typed dollar amount into cents, with plain-English guidance when it is not valid. */
export function parseMoneyInput(raw: string): Parsed {
  const s = raw.replace(/[$,\s]/g, "");
  if (s === "") return { ok: false, error: "Enter an amount, like 120.00." };
  if (/^-/.test(s) || /^\(.*\)$/.test(s)) return { ok: false, error: "Amounts cannot be negative. Enter 0 or more." };
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === ".") return { ok: false, error: "Enter a dollar amount with up to 2 decimals, like 120.00." };
  const cents = Math.round(Number(s) * 100);
  if (!Number.isSafeInteger(cents)) return { ok: false, error: "That amount is too large." };
  if (cents > MAX_CENTS) return { ok: false, error: "That amount is too large. Enter $100,000,000.00 or less." };
  return { ok: true, cents };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function computeCheckup(input: CheckupInput): CheckupResult {
  const lockedTotalCents = input.locked.reduce((s, l) => s + l.cents, 0);
  const plannedFlexibleCents = input.flexible.reduce((s, l) => s + l.plannedCents, 0);
  const actualFlexibleCents = input.flexible.reduce((s, l) => s + l.actualCents, 0);
  const flexible: FlexibleResult[] = input.flexible.map((l) => {
    const driftCents = l.actualCents - l.plannedCents;
    const drifted = l.plannedCents === 0 ? l.actualCents > 0 : Math.abs(driftCents) / l.plannedCents > DRIFT_THRESHOLD;
    return { ...l, driftCents, drifted, proposedCents: drifted ? l.actualCents : l.plannedCents };
  });
  const drifted = flexible.filter((l) => l.drifted);
  const driftedAmountCents = drifted.reduce((s, l) => s + Math.abs(l.driftCents), 0);
  const driftCents = actualFlexibleCents - plannedFlexibleCents;
  const proposedFlexibleCents = flexible.reduce((s, l) => s + l.proposedCents, 0);
  const remainingMarginCents = input.incomeCents - lockedTotalCents - actualFlexibleCents;
  const n = drifted.length;
  let verdict =
    n === 0
      ? "Your locked bills stay safe. Your flexible categories stayed within 5% of plan this month."
      : `Your locked bills stay safe. ${n} flexible ${plural(n, "category", "categories")} drifted by ${money(driftedAmountCents)} this month.`;
  if (remainingMarginCents < 0) {
    verdict += ` Spending went ${money(-remainingMarginCents)} past your income this month.`;
  }
  return {
    mode: input.mode,
    incomeCents: input.incomeCents,
    locked: input.locked.map((l) => ({ ...l })),
    flexible,
    lockedTotalCents,
    plannedFlexibleCents,
    actualFlexibleCents,
    driftCents,
    driftStatus: driftCents > 0 ? "over" : driftCents < 0 ? "under" : "on",
    plannedTotalCents: lockedTotalCents + plannedFlexibleCents,
    actualTotalCents: lockedTotalCents + actualFlexibleCents,
    remainingMarginCents,
    proposedMarginCents: input.incomeCents - lockedTotalCents - proposedFlexibleCents,
    proposedFlexibleCents,
    driftedCount: n,
    driftedAmountCents,
    verdict,
  };
}

const EMAIL_RE = /^[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}$/i;
export function validEmail(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length >= 6 && raw.length <= 254 && EMAIL_RE.test(raw.trim()) && !raw.includes("..");
}

export const isMode = (m: unknown): m is ToolMode => m === "personal" || m === "business";

const cleanName = (s: unknown, fallback: string) => {
  const t = typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "";
  return t || fallback;
};

const validCents = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_CENTS;

export type Validated = { ok: true; input: CheckupInput } | { ok: false; error: string };

/** Check a report request's figures. Rejects negative numbers, fractions of a cent, and huge lists. */
export function validateCheckupInput(body: Record<string, unknown>): Validated {
  if (!isMode(body.mode)) return { ok: false, error: "Pick Personal or Business." };
  if (!validCents(body.incomeCents)) return { ok: false, error: "Enter a valid monthly income of 0 or more." };
  const lockedRaw = Array.isArray(body.locked) ? body.locked : null;
  const flexRaw = Array.isArray(body.flexible) ? body.flexible : null;
  if (!lockedRaw || !flexRaw) return { ok: false, error: "Send your locked bills and flexible categories." };
  if (lockedRaw.length > MAX_LINES || flexRaw.length > MAX_LINES) return { ok: false, error: `Use ${MAX_LINES} lines or fewer in each list.` };
  const locked: LockedLine[] = [];
  for (const l of lockedRaw as Record<string, unknown>[]) {
    if (!l || typeof l !== "object" || !validCents(l.cents)) return { ok: false, error: "Locked bill amounts must be 0 or more." };
    if (typeof l.name === "string" && l.name.length > 200) return { ok: false, error: "Line names must be 60 characters or fewer." };
    locked.push({ name: cleanName(l.name, "Locked bill"), cents: l.cents });
  }
  const flexible: FlexibleLine[] = [];
  for (const l of flexRaw as Record<string, unknown>[]) {
    if (!l || typeof l !== "object" || !validCents(l.plannedCents) || !validCents(l.actualCents))
      return { ok: false, error: "Planned and actual amounts must be 0 or more." };
    if (typeof l.name === "string" && l.name.length > 200) return { ok: false, error: "Line names must be 60 characters or fewer." };
    flexible.push({ name: cleanName(l.name, "Category"), plannedCents: l.plannedCents, actualCents: l.actualCents });
  }
  return { ok: true, input: { mode: body.mode, incomeCents: body.incomeCents, locked, flexible } };
}

export interface SampleData {
  income: string;
  incomeLabel: string;
  lockedTitle: string;
  flexibleTitle: string;
  locked: { name: string; amount: string }[];
  flexible: { name: string; planned: string; actual: string }[];
}

export const SAMPLES: Record<ToolMode, SampleData> = {
  personal: {
    income: "6200.00",
    incomeLabel: "Monthly take-home income",
    lockedTitle: "Locked fixed bills",
    flexibleTitle: "Flexible spending categories",
    locked: [
      { name: "Rent or mortgage", amount: "1850.00" },
      { name: "Insurance", amount: "210.00" },
      { name: "Utilities", amount: "245.00" },
      { name: "Car payment", amount: "385.00" },
    ],
    flexible: [
      { name: "Groceries", planned: "650.00", actual: "742.50" },
      { name: "Gas and fuel", planned: "180.00", actual: "215.00" },
      { name: "Dining out", planned: "220.00", actual: "310.00" },
      { name: "Household supplies", planned: "90.00", actual: "84.00" },
    ],
  },
  business: {
    income: "48000.00",
    incomeLabel: "Monthly revenue",
    lockedTitle: "Locked overhead",
    flexibleTitle: "Flexible operating costs",
    locked: [
      { name: "Rent or lease", amount: "4200.00" },
      { name: "Payroll baseline", amount: "18500.00" },
      { name: "Insurance", amount: "1250.00" },
      { name: "Software", amount: "640.00" },
    ],
    flexible: [
      { name: "Materials", planned: "6200.00", actual: "7150.00" },
      { name: "Fuel", planned: "1800.00", actual: "2140.00" },
      { name: "Subcontractors", planned: "4500.00", actual: "4320.00" },
      { name: "Equipment maintenance", planned: "900.00", actual: "1280.00" },
    ],
  },
};

/** The sample set as cents, for tests and defaults. */
export function sampleInput(mode: ToolMode): CheckupInput {
  const s = SAMPLES[mode];
  const c = (v: string) => Math.round(Number(v) * 100);
  return {
    mode,
    incomeCents: c(s.income),
    locked: s.locked.map((l) => ({ name: l.name, cents: c(l.amount) })),
    flexible: s.flexible.map((l) => ({ name: l.name, plannedCents: c(l.planned), actualCents: c(l.actual) })),
  };
}

export const signupUrl = (mode: ToolMode) => mode === "personal" ? "https://livingbudget.com/signup?plan=free" : "https://livingbudget.com/signup?mode=business&plan=business";
