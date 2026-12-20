"use server";

import { redirect } from "next/navigation";
import { addTransaction, badInput, deleteTransaction, editTransaction, MAX_SPLIT_PARTS, setTransactionNote, splitTransaction, unsplitTransaction, type TransactionInput } from "@livingbudget/core";
import { inTenant, messageOf } from "@/lib/server";
import { dollarsToCents } from "@/lib/money";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

async function run(tenant: string, month: string, note: string, fn: Parameters<typeof inTenant<unknown>>[1]) {
  const path = `/app/${tenant}/transactions`;
  const m = /^\d{4}-\d{2}$/.test(month) ? month : "";
  try {
    await inTenant(tenant, fn);
  } catch (e) {
    redirect(`${path}?${new URLSearchParams({ ...(m ? { month: m } : {}), error: messageOf(e) })}`);
  }
  redirect(`${path}?${new URLSearchParams({ ...(m ? { month: m } : {}), note })}`);
}

function input(f: FormData): TransactionInput {
  const cents = dollarsToCents(f.get("amount"));
  if (cents === null || cents <= 0n) throw badInput("Enter the amount, like 25.00.");
  return {
    accountId: text(f, "account"),
    date: text(f, "date"),
    payee: text(f, "payee"),
    amountCents: text(f, "direction") === "in" ? cents : -cents,
    categoryId: text(f, "category") || null,
    note: text(f, "note") || null,
  };
}

export async function newTransaction(tenant: string, f: FormData) {
  await run(tenant, text(f, "date").slice(0, 7), "Transaction added.", (tx, c) => addTransaction(tx, c, input(f)));
}

export async function changeTransaction(tenant: string, month: string, f: FormData) {
  await run(tenant, month, "Transaction saved.", (tx, c) => editTransaction(tx, c, text(f, "transaction"), input(f)));
}

export async function removeTransaction(tenant: string, month: string, f: FormData) {
  await run(tenant, month, "Transaction removed.", (tx, c) => deleteTransaction(tx, c, text(f, "transaction")));
}

export async function noteTransaction(tenant: string, month: string, f: FormData) {
  await run(tenant, month, "Note saved.", (tx, c) => setTransactionNote(tx, c, text(f, "transaction"), text(f, "note") || null));
}

export async function split(tenant: string, month: string, f: FormData) {
  await run(tenant, month, "Split saved.", (tx, c) => {
    const parts = [];
    for (let i = 0; i < MAX_SPLIT_PARTS; i++) {
      const raw = text(f, `amount${i}`).trim();
      if (!raw) continue;
      const cents = dollarsToCents(raw);
      if (cents === null || cents < 0n) throw badInput("Enter each part as an amount, like 12.50.");
      parts.push({ categoryId: text(f, `category${i}`) || null, amountCents: cents });
    }
    return splitTransaction(tx, c, text(f, "transaction"), parts);
  });
}

export async function unsplit(tenant: string, month: string, f: FormData) {
  await run(tenant, month, "Split undone.", (tx, c) => unsplitTransaction(tx, c, text(f, "transaction")));
}
