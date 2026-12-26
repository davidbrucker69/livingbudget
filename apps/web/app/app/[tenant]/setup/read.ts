import { badInput, parseRate, type SetupChange, type SetupDebt, type SetupGoal } from "@livingbudget/core";
import { dollarsToCents } from "@/lib/money";

// What arrives from the form is only ever read field by field: text as text, dollars as cents.
export type Raw = Record<string, unknown>;
export const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
export const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.slice(0, 100).map(obj) : []);
export const str = (v: unknown, max = 400): string => (typeof v === "string" ? v.slice(0, max) : "");
export const ref = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-f-]{36}$/.test(v) ? v : null);
/** Typed dollars as cents in text; blank stays blank. */
export function money(v: unknown): string {
  const t = str(v, 40).trim();
  if (!t) return "";
  const c = dollarsToCents(t);
  if (c === null) throw badInput(`"${t}" does not read as an amount. Type it like 1,234.56.`);
  return String(c);
}

export function readGoals(r: Raw): SetupGoal[] {
  return list(r.goals).map((g, i) => ({
    key: str(g.key, 40) || `g${i}`,
    ref: ref(g.ref),
    kind: g.kind === "debt" || g.kind === "steady" ? g.kind : "savings",
    name: str(g.name),
    why: str(g.why, 400),
    target: money(g.target),
    date: str(g.date, 10),
    saved: money(g.saved),
  }));
}

export function readDebts(r: Raw): { debts: SetupDebt[]; order: "smallest" | "highest_rate"; extra: string } {
  return {
    debts: list(r.debts).map((d) => {
      const name = str(d.name).trim() || "this debt";
      const rate = parseRate(str(d.rate, 12));
      if (rate === null) throw badInput(`Enter the yearly rate for ${name}, like 24.99. Use 0 if there is none.`);
      return { ref: ref(d.ref), name: str(d.name), kind: str(d.kind, 20), balance: money(d.balance), rate, minimum: money(d.minimum), dueOn: str(d.dueOn, 10), pastDue: d.pastDue === true };
    }),
    order: r.order === "highest_rate" ? "highest_rate" : "smallest",
    extra: money(r.extra) || "0",
  };
}

export function readChanges(r: Raw): SetupChange[] {
  return list(r.changes).map((x) => {
    const amount = money(x.amount).replace("-", "") || "0";
    return { ref: ref(x.ref), name: str(x.name), amount: x.direction === "out" && amount !== "0" ? `-${amount}` : amount, startsOn: str(x.startsOn, 10), endsOn: str(x.endsOn, 10), once: x.once === true };
  });
}
