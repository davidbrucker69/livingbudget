"use server";

import { redirect } from "next/navigation";
import { bankLinkToken, linkBank, portalUrl, renameTenant, requireManualBankSync, setAccountSync, setDataSharing, setPostalCode, startCheckout, syncConnection, syncExtraAccounts, unlinkBank } from "@livingbudget/core";
import type { Interval, PaidPlan } from "@livingbudget/connectors";
import { limitSignedInKind } from "@/lib/rate-limit";
import { inTenant, messageOf, requireUser, sql } from "@/lib/server";
import { appUrl, bankDeps, stripe } from "@/lib/services";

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

/** A Link token for the browser. Returned, never stored. */
export async function linkToken(tenant: string, connectionId?: string): Promise<{ token?: string; error?: string }> {
  const deps = bankDeps();
  if (!deps) return { error: "Bank linking is not set up yet." };
  const { userId } = await requireUser();
  try {
    await limitSignedInKind(userId, "bank");
    return { token: await bankLinkToken(sql(), { userId, tenantId: tenant }, deps, connectionId) };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export async function finishLink(tenant: string, publicToken: string): Promise<{ error?: string; note?: string }> {
  const deps = bankDeps();
  if (!deps) return { error: "Bank linking is not set up yet." };
  const { userId } = await requireUser();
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
