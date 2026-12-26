"use server";

import { redirect } from "next/navigation";
import {
  addDebt,
  addPlannedChange,
  badInput,
  closeDebt,
  parseRate,
  removePlannedChange,
  saveDebtPlan,
  setBusinessCash,
  setCashOnHand,
  updateDebt,
  updateDebtBalance,
  type Caller,
  type DebtFields,
} from "@livingbudget/core";
import type { Tx } from "@livingbudget/db";
import { dollarsToCents } from "@/lib/money";
import { inTenant, messageOf, todayIn } from "@/lib/server";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
function cents(f: FormData, k: string, what: string): bigint {
  const c = dollarsToCents(f.get(k));
  if (c === null) throw badInput(`Enter ${what}, like 250.00.`);
  return c;
}

async function run(tenant: string, page: "debts" | "forecast", note: string, fn: (tx: Tx, c: Caller, today: string) => Promise<unknown>) {
  const back = (q: Record<string, string>) => redirect(`/app/${tenant}/${page}?${new URLSearchParams(q)}`);
  try {
    await inTenant(tenant, async (tx, c) => {
      const [t] = await tx`SELECT timezone FROM tenants`;
      await fn(tx, c, todayIn(t!.timezone as string));
    });
  } catch (e) {
    back({ error: messageOf(e) });
  }
  back({ note });
}

function fields(f: FormData): DebtFields {
  const rate = parseRate(text(f, "rate"));
  if (rate === null) throw badInput("Enter the yearly rate, like 24.99. Use 0 if there is none.");
  return {
    name: text(f, "name"),
    kind: text(f, "kind"),
    balanceCents: cents(f, "balance", "what you owe"),
    rateMilliPct: rate,
    minimumCents: cents(f, "minimum", "the required monthly payment"),
    dueOn: text(f, "due"),
    pastDue: f.get("pastDue") === "on",
  };
}

export async function saveNewDebt(tenant: string, f: FormData) {
  await run(tenant, "debts", "Debt added. Its payment is in your plan and your forecast.", (tx, c, today) => addDebt(tx, c, fields(f), today));
}

export async function saveDebt(tenant: string, f: FormData) {
  await run(tenant, "debts", "Saved.", (tx, c, today) => updateDebt(tx, c, text(f, "id"), fields(f), today));
}

export async function saveBalance(tenant: string, f: FormData) {
  await run(tenant, "debts", "Balance updated.", (tx, c, today) => updateDebtBalance(tx, c, text(f, "id"), cents(f, "balance", "today's balance"), today));
}

export async function endDebt(tenant: string, f: FormData) {
  const paid = text(f, "status") === "paid";
  await run(tenant, "debts", paid ? "Paid off. Well done." : "That debt is no longer tracked.", (tx, c, today) => closeDebt(tx, c, text(f, "id"), paid ? "paid" : "stopped", today));
}

export async function savePayoff(tenant: string, f: FormData) {
  await run(tenant, "debts", "Payoff plan saved. The extra is in your plan.", (tx, c, today) =>
    saveDebtPlan(tx, c, { order: text(f, "order"), extraCents: text(f, "extra").trim() ? cents(f, "extra", "the extra") : 0n }, today),
  );
}

export async function saveCash(tenant: string, f: FormData) {
  await run(tenant, "forecast", "Cash updated.", (tx, c, today) => setCashOnHand(tx, c, cents(f, "cash", "the cash you have today"), today));
}

export async function saveBusinessCash(tenant: string, f: FormData) {
  await run(tenant, "forecast", "Cash updated.", (tx, c, today) => {
    const owed = (k: string, what: string) => (text(f, k).trim() ? cents(f, k, what) : undefined);
    return setBusinessCash(tx, c, { cashCents: cents(f, "cash", "the cash you have today"), receivableCents: owed("receivable", "what customers owe you"), payableCents: owed("payable", "what you owe vendors") }, today);
  });
}

export async function saveChange(tenant: string, f: FormData) {
  await run(tenant, "forecast", "Added to the forecast.", (tx, c) => {
    const amount = cents(f, "amount", "an amount");
    if (amount < 0n) throw badInput("Enter the amount without a minus sign, and pick going out or coming in.");
    return addPlannedChange(tx, c, { name: text(f, "name"), amountCents: text(f, "direction") === "in" ? amount : -amount, startsOn: text(f, "starts"), endsOn: text(f, "ends") || null, once: text(f, "once") !== "monthly" });
  });
}

export async function dropChange(tenant: string, f: FormData) {
  await run(tenant, "forecast", "Removed.", (tx, c) => removePlannedChange(tx, c, text(f, "id")));
}
