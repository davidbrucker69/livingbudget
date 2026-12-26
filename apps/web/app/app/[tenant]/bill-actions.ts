"use server";

import { redirect } from "next/navigation";
import { addBill, addSuggestedBill, badInput, dismissSuggestion, stopBill, updateBill, setCommitmentLock, type BillInput } from "@livingbudget/core";
import { inTenant, messageOf, todayIn } from "@/lib/server";
import { dollarsToCents } from "@/lib/money";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (tenant: string, q: Record<string, string>) => redirect(`/app/${tenant}/bills?${new URLSearchParams(q).toString()}`);

function input(f: FormData): BillInput {
  const cents = dollarsToCents(f.get("amount"));
  if (cents === null) throw badInput("Enter the amount, like 85.00.");
  return {
    name: text(f, "name"),
    categoryId: text(f, "category"),
    amountCents: cents,
    frequency: text(f, "frequency"),
    startsOn: text(f, "starts"),
    endsOn: text(f, "ends") || null,
    matchPayee: text(f, "payee") || null,
    paidBy: text(f, "paidBy") || null,
  };
}

async function run(tenant: string, note: string, fn: Parameters<typeof inTenant>[1]) {
  try {
    await inTenant(tenant, fn);
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note });
}

export async function saveNewBill(tenant: string, f: FormData) {
  await run(tenant, "Bill added.", (tx, c) => addBill(tx, c, input(f), { lock: f.get("lock") === "on" }));
}

export async function saveBill(tenant: string, f: FormData) {
  await run(tenant, "Bill saved.", (tx, c) => updateBill(tx, c, text(f, "id"), input(f)));
}

export async function lockBill(tenant: string, f: FormData) {
  await run(tenant, text(f, "lock") === "1" ? "Bill locked in the plan." : "Bill unlocked.", (tx, c) => setCommitmentLock(tx, c, text(f, "id"), text(f, "lock") === "1"));
}

export async function endBill(tenant: string, f: FormData) {
  await run(tenant, "Bill stopped.", (tx, c) => stopBill(tx, c, text(f, "id")));
}

export async function acceptSuggestion(tenant: string, f: FormData) {
  await run(tenant, "Bill added.", async (tx, c) => {
    const [t] = await tx`SELECT timezone FROM tenants`;
    return addSuggestedBill(tx, c, text(f, "payee"), todayIn(t!.timezone as string), text(f, "category") || null);
  });
}

export async function skipSuggestion(tenant: string, f: FormData) {
  await run(tenant, "We will not suggest that one again.", (tx, c) => dismissSuggestion(tx, c, text(f, "payee")));
}
