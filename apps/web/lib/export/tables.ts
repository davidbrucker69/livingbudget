import type { BusinessPlanExport, CheckupLogRow, PersonalBudgetExport, TransactionExportRow } from "@livingbudget/core";
import { monthLabel } from "@livingbudget/engine";
import { CATEGORY_KIND, isoDay, LEDGER_TYPE, proposalStatus } from "./labels";
import { money, type Cell, type Table } from "./sheet";

// The data behind each download, laid out as tables. One table per sheet in Excel; a CSV
// download is one of these tables.

const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

export function personalBudgetTable(d: PersonalBudgetExport): Table {
  const cols = d.months.map((m) => ({ header: monthLabel(m), money: true }));
  return {
    name: "Budget",
    title: `${d.budget.name}: plan by month`,
    columns: [{ header: "Category", width: 28 }, { header: "Kind" }, ...cols, { header: "Year", money: true }],
    rows: d.categories.map((c) => [c.name, CATEGORY_KIND[c.kind] ?? c.kind, ...c.planned.map(money), money(sum(c.planned))]),
  };
}

export function personalActualTable(d: PersonalBudgetExport): Table {
  const rows: Cell[][] = [];
  d.months.forEach((m, i) => {
    for (const c of d.categories) {
      const plan = c.planned[i]!;
      const act = c.actual[i]!;
      if (plan === 0n && act === 0n) continue;
      // Positive is better than plan: spent less, or earned more (same as the screen).
      const diff = c.kind === "income" ? act - plan : plan - act;
      rows.push([m, c.name, CATEGORY_KIND[c.kind] ?? c.kind, money(plan), money(act), money(diff)]);
    }
  });
  return {
    name: "Plan vs actual",
    title: `${d.budget.name}: plan against actual (positive is better than plan)`,
    columns: [{ header: "Month" }, { header: "Category", width: 28 }, { header: "Kind" }, { header: "Plan", money: true }, { header: "Actual", money: true }, { header: "Difference", money: true }],
    rows,
  };
}

export function checkupLogTable(rows: readonly CheckupLogRow[], timezone: string, per: "month" | "year"): Table {
  return {
    name: "Checkups",
    title: "Every change a checkup suggested, and what became of it",
    columns: [
      { header: "Checkup date" },
      { header: "Suggestion", width: 36 },
      { header: "Why", width: 70 },
      { header: `From ($ per ${per})`, money: true },
      { header: `To ($ per ${per})`, money: true },
      { header: "Your amount", money: true },
      { header: "Outcome", width: 28 },
      { header: "Decided on" },
    ],
    rows: rows.map((p) => [
      isoDay(p.runAt, timezone),
      p.title,
      p.explanation ? `${p.ruleText} ${p.explanation}` : p.ruleText,
      p.fromCents === null ? null : money(p.fromCents),
      p.toCents === null ? null : money(p.toCents),
      p.editedToCents === null ? null : money(p.editedToCents),
      proposalStatus(p.status, p.toCents !== null),
      p.decidedOn,
    ]),
  };
}

export function transactionsTable(rows: readonly TransactionExportRow[], title: string): Table {
  return {
    name: "Transactions",
    title,
    columns: [
      { header: "Date" },
      { header: "Payee", width: 34 },
      { header: "Account", width: 20 },
      { header: "Category", width: 20 },
      { header: "Amount", money: true },
      { header: "Transfer" },
      { header: "One time" },
      { header: "Pending" },
      { header: "Note", width: 30 },
    ],
    rows: rows.map((r) => [r.date, r.payee, r.account, r.category ?? "Uncategorized", money(r.amountCents), r.transfer, r.oneTime, r.pending, r.note]),
  };
}

export function salesTable(d: BusinessPlanExport): Table {
  const rows: Cell[][] = d.sales.map((s) => [s.name, money(s.cents)]);
  if (d.pricingAdjustmentCents !== 0n) rows.push(["Pricing adjustment", money(d.pricingAdjustmentCents)]);
  return {
    name: "Sales",
    title: `${d.budget.name}: sales for the year`,
    columns: [{ header: "Kind of work", width: 30 }, { header: "Sales for the year", money: true }],
    rows,
    totalRow: ["Total", money(sum(d.sales.map((s) => s.cents)) + d.pricingAdjustmentCents)],
  };
}

export function overheadTable(d: BusinessPlanExport): Table {
  return {
    name: "Overhead",
    title: `${d.budget.name}: overhead for the year`,
    columns: [{ header: "Line", width: 30 }, { header: "Kind" }, { header: "Amount for the year", money: true }, { header: "From accounts", width: 40 }],
    rows: d.overhead.map((l) => [l.name, l.kind, money(l.cents), l.accounts]),
    totalRow: ["Total", null, money(sum(d.overhead.map((l) => l.cents))), null],
  };
}

export function booksTable(d: BusinessPlanExport): Table {
  return {
    name: "Books",
    title: `${d.entity ?? d.budget.name}: profit and loss by month, as loaded from your books`,
    columns: [
      { header: "Account number" },
      { header: "Account", width: 30 },
      { header: "Type", width: 18 },
      ...d.books.months.map((m) => ({ header: monthLabel(m), money: true })),
      { header: "Year", money: true },
    ],
    rows: d.books.accounts.map((a) => [a.number, a.name, LEDGER_TYPE[a.type] ?? a.type, ...a.amounts.map(money), money(sum(a.amounts))]),
  };
}
