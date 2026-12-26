import type { BusinessAnswers, SetupCrew, SetupDivision, SetupOverhead } from "@livingbudget/core";
import { dollars, orBlank, sharedToForm, type FormChange, type FormDebt } from "./form-answers";

// The business setup's answers as they sit in the form, with typed dollars in place of cents.

export type FormCrew = Omit<SetupCrew, "count" | "hours"> & { count: string; hours: string };
export type BusinessFormAnswers = Omit<BusinessAnswers, "had" | "entity" | "booksFrom" | "debts" | "changes" | "crew" | "cash" | "owner"> & {
  crew: FormCrew[];
  cash: string;
  owner: Omit<BusinessAnswers["owner"], "amount"> & { amount: string };
  debts: FormDebt[];
  changes: FormChange[];
};
export type { SetupDivision, SetupOverhead };

export function toBusinessForm(a: BusinessAnswers): BusinessFormAnswers {
  const { had: _had, entity: _entity, booksFrom: _books, ...rest } = a;
  return {
    ...rest,
    ...sharedToForm(a),
    divisions: a.divisions.map((d) => ({ ...d, sales: orBlank(d.sales), materials: orBlank(d.materials), subs: orBlank(d.subs) })),
    jobEquipment: orBlank(a.jobEquipment),
    rentals: orBlank(a.rentals),
    months: a.months.map(dollars),
    crew: a.crew.map((l) => ({ ...l, count: String(l.count), hours: l.hours ? String(l.hours) : "", rate: dollars(l.rate) })),
    overhead: a.overhead.map((o) => ({ ...o, amount: dollars(o.amount) })),
    owner: { ...a.owner, amount: dollars(a.owner.amount) },
    cash: dollars(a.cash),
    receivable: orBlank(a.receivable),
    payable: orBlank(a.payable),
    tax: { ...a.tax, amount: orBlank(a.tax.amount) },
  };
}
