"use server";

import { redirect } from "next/navigation";
import {
  applySetupFix,
  badInput,
  finishSetup,
  saveSetupStep,
  SETUP_STEPS,
  SITUATIONS,
  startSetup,
  type SetupAnswers,
  type SetupFix,
  type SetupStep,
} from "@livingbudget/core";
import type { Tx } from "@livingbudget/db";
import { inTenant, messageOf, todayIn } from "@/lib/server";
import { list, money, obj, readChanges, readDebts, readGoals, ref, str } from "./read";

const today = async (tx: Tx) => {
  const [t] = await tx`SELECT timezone FROM tenants`;
  return todayIn(t!.timezone as string);
};

export async function beginSetup(tenant: string) {
  try {
    await inTenant(tenant, async (tx, c) => startSetup(tx, c, await today(tx)));
  } catch (e) {
    redirect(`/app/${tenant}/setup?${new URLSearchParams({ error: messageOf(e) })}`);
  }
  redirect(`/app/${tenant}/setup`);
}

function readStep(step: SetupStep, raw: unknown): Partial<SetupAnswers> {
  const r = obj(raw);
  switch (step) {
    case "situation":
      return { situations: SITUATIONS.filter((s) => Array.isArray(r.situations) && r.situations.includes(s)) };
    case "goals":
      return { goals: readGoals(r) };
    case "income":
      return {
        incomes: list(r.incomes).map((s) => ({ ref: ref(s.ref), name: str(s.name), amount: money(s.amount), frequency: str(s.frequency, 20), nextOn: str(s.nextOn, 10), varies: s.varies === true, usual: money(s.usual), best: money(s.best) })),
        cash: money(r.cash) || null,
      };
    case "bills":
      return { bills: list(r.bills).map((b) => ({ ref: ref(b.ref), name: str(b.name), amount: money(b.amount), frequency: str(b.frequency, 20), nextOn: str(b.nextOn, 10), locked: b.locked === true, paidBy: str(b.paidBy, 60), late: b.late === true })) };
    case "spending":
      return { spending: list(r.spending).map((s) => ({ name: str(s.name), amount: money(s.amount), flexible: s.flexible === true })) };
    case "personal": {
      const personal = money(r.personal) || null;
      if (personal === "0" && r.zeroOk !== true) throw badInput("Are you sure you want nothing for yourself? Tick the box to start at $0.00, or type even a small amount.");
      return { personal };
    }
    case "debts":
      return readDebts(r);
    case "changes":
      return { changes: readChanges(r) };
    case "settings":
      return { checkups: r.checkups === true, runDay: Number(r.runDay), reminders: r.reminders === true };
    default:
      return {};
  }
}

/** Save one step and go on to the next, or say what needs fixing without losing what was typed. */
export async function saveStep(tenant: string, step: string, raw: unknown): Promise<{ error: string }> {
  let next: SetupStep;
  try {
    if (!(SETUP_STEPS as readonly string[]).includes(step)) throw badInput("Start setup again.");
    const s = step as SetupStep;
    next = await inTenant(tenant, async (tx, c) => (await saveSetupStep(tx, c, s, readStep(s, raw), await today(tx))).step);
  } catch (e) {
    return { error: messageOf(e) };
  }
  redirect(`/app/${tenant}/setup?step=${next}`);
}

export async function takeFix(tenant: string, f: FormData) {
  const how = String(f.get("how") ?? "");
  const q = new URLSearchParams({ step: "check" });
  try {
    if (!["later", "smaller", "extra", "trims", "keep"].includes(how)) throw badInput("Pick one of the choices.");
    await inTenant(tenant, async (tx, c) => applySetupFix(tx, c, { how, goal: String(f.get("goal") ?? "") } as SetupFix, await today(tx)));
    if (how === "keep") q.set("step", "settings");
  } catch (e) {
    q.set("error", messageOf(e));
  }
  redirect(`/app/${tenant}/setup?${q}`);
}

export async function finish(tenant: string) {
  try {
    await inTenant(tenant, async (tx, c) => finishSetup(tx, c, await today(tx)));
  } catch (e) {
    redirect(`/app/${tenant}/setup?${new URLSearchParams({ step: "review", error: messageOf(e) })}`);
  }
  redirect(`/app/${tenant}/setup/done`);
}
