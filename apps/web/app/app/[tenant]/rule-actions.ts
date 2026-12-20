"use server";

import { redirect } from "next/navigation";
import { addRule, applyRules, badInput, moveRule, removeRule, updateRule, type Direction, type RuleInput } from "@livingbudget/core";
import { inTenant, messageOf } from "@/lib/server";
import { dollarsToCents } from "@/lib/money";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

async function run(tenant: string, fn: Parameters<typeof inTenant<string>>[1]) {
  let note = "";
  try {
    note = await inTenant(tenant, fn);
  } catch (e) {
    redirect(`/app/${tenant}/rules?${new URLSearchParams({ error: messageOf(e) })}`);
  }
  redirect(`/app/${tenant}/rules?${new URLSearchParams({ note })}`);
}

function size(f: FormData, k: string): bigint | null {
  const raw = text(f, k).trim();
  if (!raw) return null;
  const c = dollarsToCents(raw);
  if (c === null || c < 0n) throw badInput("Enter amounts like 50.00.");
  return c;
}

function input(f: FormData): RuleInput {
  return {
    categoryId: text(f, "category"),
    payeeContains: text(f, "payee") || null,
    direction: (text(f, "direction") || "any") as Direction,
    minCents: size(f, "min"),
    maxCents: size(f, "max"),
    accountId: text(f, "account") || null,
  };
}

export async function newRule(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await addRule(tx, c, input(f));
    if (f.get("apply") === "on") return `Rule added. ${await applyRules(tx, c)} transactions got a category.`;
    return "Rule added.";
  });
}

export async function saveRule(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await updateRule(tx, c, text(f, "id"), input(f));
    return "Rule saved.";
  });
}

export async function deleteRule(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await removeRule(tx, c, text(f, "id"));
    return "Rule removed. Transactions it already sorted keep their category.";
  });
}

export async function shiftRule(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await moveRule(tx, c, text(f, "id"), text(f, "dir") === "down" ? "down" : "up");
    return "Order saved.";
  });
}

export async function runRules(tenant: string) {
  await run(tenant, async (tx, c) => `${await applyRules(tx, c)} transactions got a category.`);
}
