"use server";

import { redirect } from "next/navigation";
import { bankLinkToken, bankMfaState, linkBank, portalUrl, renameTenant, requireManualBankSync, setAccountSync, setDataSharing, setPostalCode, startCheckout, syncConnection, syncExtraAccounts, unlinkAllBanks, unlinkBank } from "@livingbudget/core";
import type { Interval, PaidPlan } from "@livingbudget/connectors";
import { limitSignedInKind } from "@/lib/rate-limit";
import { cookies } from "next/headers";
import { inTenant, messageOf, requireUser, SESSION_COOKIE, sql } from "@/lib/server";
import { appUrl, bankDeps, stripe } from "@/lib/services";
import { storePlaidCookie } from "@/lib/plaid-oauth-cookie";
import { PLAID_PENDING_COOKIE } from "@/lib/plaid-oauth";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (path: string, q: Record<string, string>) => redirect(`${path}?${new URLSearchParams(q).toString()}`);

/** After a bank link changes, keep the extra account charge in step (when billing is on). */
async function rebill(tenant: string) {
  const s = stripe();
  if (!s) return;
  try {
    await syncExtraAccounts(sql(), tenant, s);
  } catch (e) {
    // The link itself worked; the charge catches up on the next change.
    console.error("extra account billing failed", { error: (e as Error).message });
  }
}

export async function choosePlan(tenant: string, f: FormData) {
  const s = stripe();
  const path = `/app/${tenant}/billing`;
  if (!s) back(path, { error: "Billing is not set up yet." });
  const { userId } = await requireUser();
  let url = "";
  try {
    await limitSignedInKind(userId, "checkout");
    url = await startCheckout(sql(), { userId, tenantId: tenant }, s!, {
      plan: text(f, "plan") as PaidPlan,
      interval: (text(f, "interval") === "year" ? "year" : "month") as Interval,
      appUrl: appUrl(),
    });
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  redirect(url);
}

export async function manageBilling(tenant: string) {
  const s = stripe();
  const path = `/app/${tenant}/billing`;
  if (!s) back(path, { error: "Billing is not set up yet." });
  const { userId } = await requireUser();
  let url = "";
  try {
    await limitSignedInKind(userId, "checkout");
    url = await portalUrl(sql(), { userId, tenantId: tenant }, s!, appUrl());
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  redirect(url);
}

/** A Link token for the browser. When redirects are on, an encrypted cookie keeps it for the return from the bank. */
export async function linkToken(tenant: string, connectionId?: string): Promise<{ token?: string; pendingId?: string; error?: string }> {
  const deps = bankDeps();
  if (!deps) return { error: "Bank linking is not set up yet." };
  const { userId } = await requireUser();
  if (!(await passedBankTwoStep(userId))) return { error: TWO_STEP_NEEDED };
  try {
    await limitSignedInKind(userId, "bank");
    const token = await bankLinkToken(sql(), { userId, tenantId: tenant }, deps, connectionId);
    if (deps.redirectUri) {
      const pendingId = await storePlaidCookie({ userId, tenant, token, connectionId });
      return { token, pendingId };
    }
    const jar = await cookies();
    if (jar.get(PLAID_PENDING_COOKIE)) jar.delete(PLAID_PENDING_COOKIE);
    return { token };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export async function finishLink(tenant: string, publicToken: string): Promise<{ error?: string; note?: string }> {
  const deps = bankDeps();
  if (!deps) return { error: "Bank linking is not set up yet." };
  const { userId } = await requireUser();
  if (!(await passedBankTwoStep(userId))) return { error: TWO_STEP_NEEDED };
  try {
    await limitSignedInKind(userId, "bank");
    const r = await linkBank(sql(), { userId, tenantId: tenant }, deps, publicToken);
    await rebill(tenant);
    return { note: `Linked ${r.accounts} account${r.accounts === 1 ? "" : "s"} and brought in ${r.added} transaction${r.added === 1 ? "" : "s"}.` };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

/** After the person fixes a bank sign in: sync, which marks the link working again. */
export async function finishRelink(tenant: string, connectionId: string): Promise<{ error?: string; note?: string }> {
  const deps = bankDeps();
  if (!deps) return { error: "Bank linking is not set up yet." };
  try {
    const { userId } = await requireUser();
    if (!(await passedBankTwoStep(userId))) return { error: TWO_STEP_NEEDED };
    await limitSignedInKind(userId, "bank");
    await inTenant(tenant, async (tx, c) => {
      requireManualBankSync(c);
      const [cn] = await tx`SELECT 1 AS x FROM connections WHERE id = ${connectionId}`;
      if (!cn) throw new Error("not found");
    });
    const r = await syncConnection(sql(), tenant, connectionId, deps);
    return r.status === "active" ? { note: "The bank is working again." } : { error: "The bank still needs you to sign in." };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export async function syncNow(tenant: string, f: FormData) {
  const deps = bankDeps();
  const path = `/app/${tenant}/banks`;
  if (!deps) back(path, { error: "Bank linking is not set up yet." });
  const id = text(f, "connection");
  let note = "";
  try {
    const { userId } = await requireUser();
    if (!(await passedBankTwoStep(userId))) back(path, { error: TWO_STEP_NEEDED });
    await limitSignedInKind(userId, "bank");
    await inTenant(tenant, async (tx, c) => {
      requireManualBankSync(c);
      const [cn] = await tx`SELECT 1 AS x FROM connections WHERE id = ${id}`;
      if (!cn) throw new Error("not found");
    });
    const r = await syncConnection(sql(), tenant, id, deps!);
    note = r.status === "needs_relink" ? "The bank needs you to sign in again." : `Up to date. ${r.added} new.`;
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note });
}

export async function toggleAccountSync(tenant: string, f: FormData) {
  const path = `/app/${tenant}/banks`;
  const { userId } = await requireUser();
  if (!(await passedBankTwoStep(userId))) back(path, { error: TWO_STEP_NEEDED });
  try {
    await inTenant(tenant, (tx, c) => setAccountSync(tx, c, text(f, "account"), text(f, "on") === "1"));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  await rebill(tenant);
  redirect(path);
}

export async function unlink(tenant: string, f: FormData) {
  const deps = bankDeps();
  const path = `/app/${tenant}/banks`;
  if (!deps) back(path, { error: "Bank linking is not set up yet." });
  const { userId } = await requireUser();
  try {
    await unlinkBank(sql(), { userId, tenantId: tenant }, deps!, text(f, "connection"));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  await rebill(tenant);
  back(path, { note: "Bank unlinked. Its transactions stay." });
}

export async function saveTenantName(tenant: string, f: FormData) {
  const path = `/app/${tenant}/settings`;
  try {
    await inTenant(tenant, (tx, c) => renameTenant(tx, c, text(f, "name")));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: "Name saved." });
}

export async function savePostalCode(tenant: string, f: FormData) {
  const path = `/app/${tenant}/settings`;
  try {
    await inTenant(tenant, (tx, c) => setPostalCode(tx, c, text(f, "postalCode")));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: "ZIP code saved." });
}

export async function saveDataSharing(tenant: string, f: FormData) {
  const path = `/app/${tenant}/settings`;
  const on = text(f, "on") === "1";
  try {
    await inTenant(tenant, (tx, c) => setDataSharing(tx, c, on));
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  back(path, { note: on ? "Anonymous totals are on." : "Anonymous totals are off." });
}

/** From the two-step sign in screen: disconnect every linked bank in this budget. */
export async function disconnectAllBanks(tenant: string) {
  const path = `/app/${tenant}/banks`;
  const deps = bankDeps();
  if (!deps) back(path, { error: "Bank linking is not set up yet." });
  const { userId } = await requireUser();
  let n = 0;
  try {
    n = await unlinkAllBanks(sql(), { userId, tenantId: tenant }, deps!);
  } catch (e) {
    back(path, { error: messageOf(e) });
  }
  await rebill(tenant);
  back("/app", { note: n === 1 ? "Bank disconnected. Its transactions stay." : `${n} banks disconnected. Their transactions stay.` });
}


const TWO_STEP_NEEDED = "Linked banks need two-step sign in. Open Linked banks to set it up.";

/** Refuse bank actions from a session that has not passed two-step sign in. */
async function passedBankTwoStep(userId: string): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  return (await bankMfaState(sql(), userId, token)) === "ok";
}
