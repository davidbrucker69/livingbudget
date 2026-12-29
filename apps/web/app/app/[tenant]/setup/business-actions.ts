"use server";

import { redirect } from "next/navigation";
import {
  applyBusinessFix,
  badInput,
  BUSINESS_SITUATIONS,
  BUSINESS_STEPS,
  finishBusinessSetup,
  importBooks,
  saveBusinessStep,
  setupCompany,
  setupFromBooks,
  startBusinessSetup,
  type BusinessAnswers,
  type BusinessFix,
  type BusinessStep,
} from "@livingbudget/core";
import type { Tx } from "@livingbudget/db";
import { readBooksFile } from "@/lib/books-file";
import { limitSignedInKind } from "@/lib/rate-limit";
import { inTenant, messageOf, requireUser, todayIn } from "@/lib/server";
import { list, money, obj, readChanges, readDebts, readGoals, ref, str } from "./read";

const today = async (tx: Tx) => {
  const [t] = await tx`SELECT timezone FROM tenants`;
  return todayIn(t!.timezone as string);
};
const setupUrl = (tenant: string, q: Record<string, string> = {}) => `/app/${tenant}/setup${Object.keys(q).length ? `?${new URLSearchParams(q)}` : ""}`;

export async function beginBusinessSetup(tenant: string, f: FormData) {
  try {
    const company = ref(f.get("company"));
    await inTenant(tenant, async (tx, c) => startBusinessSetup(tx, c, await today(tx), company ?? undefined));
  } catch (e) {
    redirect(setupUrl(tenant, { error: messageOf(e) }));
  }
  redirect(setupUrl(tenant));
}

const refs = (v: unknown): string[] => (Array.isArray(v) ? v.slice(0, 200).map(ref).filter((x): x is string => !!x) : []);
const whole = (v: unknown): number => {
  const t = str(v, 12).replace(/[,\s]/g, "");
  return /^\d{1,6}$/.test(t) ? Number(t) : 0;
};

function readStep(step: BusinessStep, raw: unknown): Partial<BusinessAnswers> {
  const r = obj(raw);
  switch (step) {
    case "situation":
      return { situations: BUSINESS_SITUATIONS.filter((s) => Array.isArray(r.situations) && r.situations.includes(s)), company: str(r.company, 200) };
    case "goals":
      return { goals: readGoals(r) };
    case "sales":
      return {
        divisions: list(r.divisions).map((d) => ({ ref: ref(d.ref), name: str(d.name), sales: money(d.sales), materials: money(d.materials), subs: money(d.subs) })),
        jobEquipment: money(r.jobEquipment),
        rentals: money(r.rentals),
        season: r.season === "months" ? "months" : "even",
        months: Array.from({ length: 12 }, (_, i) => money(Array.isArray(r.months) ? r.months[i] : "")),
      };
    case "crew":
      return {
        crew: list(r.crew).map((l) => ({ ref: ref(l.ref), name: str(l.name), payType: l.payType === "salary" ? "salary" : "hourly", count: whole(l.count), hours: whole(l.hours), rate: money(l.rate) })),
        burden: str(r.burden, 12),
        crewFollows: r.crewFollows === true,
        payrollFrequency: str(r.payrollFrequency, 20),
        payrollNext: str(r.payrollNext, 10),
      };
    case "overhead":
      return {
        overhead: list(r.overhead).map((o) => ({
          ref: ref(o.ref),
          name: str(o.name),
          kind: o.kind === "wage" || o.kind === "equipment" ? o.kind : "expense",
          amount: money(o.amount),
          frequency: str(o.frequency, 20),
          nextOn: str(o.nextOn, 10),
          flexible: o.flexible === true,
          accounts: refs(o.accounts),
        })),
      };
    case "owner": {
      const o = obj(r.owner);
      const amount = money(o.amount) || null;
      if (amount === "0" && r.zeroOk !== true) throw badInput("Are you sure you want to pay yourself nothing? Tick the box to start at $0.00, or type even a small amount.");
      return { owner: { ref: ref(o.ref), amount, frequency: str(o.frequency, 20), nextOn: str(o.nextOn, 10), onPayroll: o.onPayroll === true, accounts: refs(o.accounts) }, targetMargin: str(r.targetMargin, 12) };
    }
    case "cash": {
      const t = obj(r.tax);
      return {
        cash: money(r.cash) || null,
        customerDays: Number(r.customerDays),
        vendorDays: Number(r.vendorDays),
        receivable: money(r.receivable),
        payable: money(r.payable),
        tax: { amount: money(t.amount), frequency: str(t.frequency, 20), nextOn: str(t.nextOn, 10) },
      };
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
export async function saveBusinessStepAction(tenant: string, step: string, raw: unknown): Promise<{ error: string }> {
  let next: BusinessStep;
  try {
    if (!(BUSINESS_STEPS as readonly string[]).includes(step)) throw badInput("Start setup again.");
    const s = step as BusinessStep;
    next = await inTenant(tenant, async (tx, c) => (await saveBusinessStep(tx, c, s, readStep(s, raw), await today(tx))).step);
  } catch (e) {
    return { error: messageOf(e) };
  }
  redirect(setupUrl(tenant, { step: next }));
}

/** Load a profit and loss during setup, and fill in what is still blank from it. */
export async function loadBooksInSetup(tenant: string, f: FormData) {
  const q: Record<string, string> = { step: "books" };
  try {
    const { userId } = await requireUser();
    await inTenant(tenant, async () => undefined);
    await limitSignedInKind(userId, "import");
    const book = await readBooksFile(f.get("file"));
    const r = await inTenant(tenant, async (tx, c) => {
      const entityId = await setupCompany(tx, c);
      await importBooks(tx, c, { entityId, ...book });
      return setupFromBooks(tx, c, await today(tx));
    });
    q.loaded = String(r.months);
  } catch (e) {
    q.error = messageOf(e);
  }
  redirect(setupUrl(tenant, q));
}

/** Take one of the choices on the check step. */
export async function takeBusinessFix(tenant: string, f: FormData) {
  const how = String(f.get("how") ?? "");
  const q: Record<string, string> = { step: "check" };
  try {
    if (!["later", "smaller", "extra", "trims", "prices", "target", "keep"].includes(how)) throw badInput("Pick one of the choices.");
    await inTenant(tenant, async (tx, c) => applyBusinessFix(tx, c, { how, goal: String(f.get("goal") ?? "") } as BusinessFix, await today(tx)));
    if (how === "keep") q.step = "settings";
  } catch (e) {
    q.error = messageOf(e);
  }
  redirect(setupUrl(tenant, q));
}

export async function finishBusiness(tenant: string) {
  try {
    await inTenant(tenant, async (tx, c) => finishBusinessSetup(tx, c, await today(tx)));
  } catch (e) {
    redirect(setupUrl(tenant, { step: "review", error: messageOf(e) }));
  }
  redirect(`/app/${tenant}/setup/done`);
}
