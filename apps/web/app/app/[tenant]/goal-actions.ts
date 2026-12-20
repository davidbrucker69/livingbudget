"use server";

import { redirect } from "next/navigation";
import { adjustGoal, badInput, closeGoal, createGoal, scheduleGoal, updateGoal } from "@livingbudget/core";
import type { Tx } from "@livingbudget/db";
import { inTenant, messageOf, todayIn } from "@/lib/server";
import { dollarsToCents, usd } from "@/lib/money";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (tenant: string, q: Record<string, string>) => redirect(`/app/${tenant}/goals?${new URLSearchParams(q).toString()}`);

function cents(f: FormData, k: string, what: string, optional = false): bigint {
  const raw = f.get(k);
  if (optional && (raw === null || String(raw).trim() === "")) return 0n;
  const c = dollarsToCents(raw);
  if (c === null) throw badInput(`Enter ${what}, like 250.00.`);
  return c;
}

const today = async (tx: Tx) => {
  const [t] = await tx`SELECT timezone FROM tenants`;
  return todayIn(t!.timezone as string);
};

async function run(tenant: string, fn: Parameters<typeof inTenant<string>>[1]) {
  let note = "";
  try {
    note = await inTenant(tenant, fn);
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note });
}

const fields = (f: FormData) => ({
  name: text(f, "name"),
  targetCents: cents(f, "target", "the target"),
  targetDate: text(f, "date") || null,
  alreadySavedCents: cents(f, "saved", "what is saved", true),
});

export async function saveNewGoal(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await createGoal(tx, c, { ...fields(f), categoryId: text(f, "category") || null }, await today(tx));
    return "Goal added.";
  });
}

export async function saveGoal(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    await updateGoal(tx, c, text(f, "id"), fields(f), await today(tx));
    return "Goal saved.";
  });
}

export async function recordToGoal(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => {
    const amount = cents(f, "amount", "an amount");
    const sign = text(f, "direction") === "out" ? -1n : 1n;
    await adjustGoal(tx, c, text(f, "id"), amount * sign, await today(tx), text(f, "note") || null);
    return sign > 0n ? "Added to the goal." : "Taken from the goal.";
  });
}

export async function scheduleForGoal(tenant: string, f: FormData) {
  await run(tenant, async (tx, c) => `Monthly schedule set to ${usd(await scheduleGoal(tx, c, text(f, "id"), await today(tx)))}.`);
}

export async function finishGoal(tenant: string, f: FormData) {
  const status = text(f, "status") === "stopped" ? "stopped" : "reached";
  await run(tenant, async (tx, c) => {
    await closeGoal(tx, c, text(f, "id"), status);
    return status === "reached" ? "Goal reached. Nice work." : "Goal stopped.";
  });
}
