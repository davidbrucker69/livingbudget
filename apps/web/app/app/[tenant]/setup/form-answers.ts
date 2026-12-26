import type { SetupAnswers, SharedAnswers, SetupBill, SetupChange, SetupDebt, SetupGoal, SetupIncome, SetupSpending } from "@livingbudget/core";

// The wizard's answers as they sit in the form: the same shape as what is saved, with typed
// dollars in place of cents. The server reads them back; nothing here does money math.

export type FormDebt = Omit<SetupDebt, "rate"> & { rate: string };
export type FormChange = Omit<SetupChange, "amount"> & { amount: string; direction: "in" | "out" };
export type FormAnswers = Omit<SetupAnswers, "had" | "debts" | "changes" | "cash" | "personal"> & { cash: string; personal: string; debts: FormDebt[]; changes: FormChange[] };
export type { SetupBill, SetupGoal, SetupIncome, SetupSpending };

export const dollars = (c: string | null): string => {
  if (c === null || c === "") return "";
  const v = BigInt(c);
  const a = v < 0n ? -v : v;
  return `${v < 0n ? "-" : ""}${a / 100n}.${(a % 100n).toString().padStart(2, "0")}`;
};
/** An amount nobody typed yet shows as blank rather than 0.00. */
export const orBlank = (c: string) => (c === "0" ? "" : dollars(c));
const rate = (milli: number) => {
  const s = String(milli).padStart(4, "0");
  return `${s.slice(0, -3)}.${s.slice(-3).replace(/0$/, "")}`;
};

/** Goals, debts and changes, which a household and a business fill in the same way. */
export const sharedToForm = (a: SharedAnswers) => ({
  goals: a.goals.map((g) => ({ ...g, target: orBlank(g.target), saved: orBlank(g.saved) })),
  debts: a.debts.map((d): FormDebt => ({ ...d, balance: dollars(d.balance), minimum: dollars(d.minimum), rate: rate(d.rate) })),
  order: a.order,
  extra: orBlank(a.extra),
  changes: a.changes.map((x): FormChange => ({ ...x, amount: dollars(x.amount.replace("-", "")), direction: x.amount.startsWith("-") ? "out" : "in" })),
});

export function toForm(a: SetupAnswers): FormAnswers {
  const { had: _had, ...rest } = a;
  return {
    ...rest,
    ...sharedToForm(a),
    incomes: a.incomes.map((s) => ({ ...s, amount: dollars(s.amount), usual: dollars(s.usual), best: dollars(s.best) })),
    cash: dollars(a.cash),
    bills: a.bills.map((b) => ({ ...b, amount: dollars(b.amount) })),
    spending: a.spending.map((s) => ({ ...s, amount: dollars(s.amount) })),
    personal: dollars(a.personal),
  };
}
