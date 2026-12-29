"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createPluginSite, revokePluginSite, startCheckout, updatePluginSite } from "@livingbudget/core";
import { limitSignedInKind } from "@/lib/rate-limit";
import { inTenant, messageOf, requireUser, sql } from "@/lib/server";
import { appUrl, stripe } from "@/lib/services";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (tenant: string, q: { error?: string; note?: string }): never =>
  redirect(`/app/${tenant}/wordpress?${new URLSearchParams(q as Record<string, string>).toString()}`);

export interface NewSiteState {
  key?: string;
  name?: string;
  error?: string;
}

/** Make a site key. The key goes back to the page once, never into a URL or a log. */
export async function addSite(tenant: string, _prev: NewSiteState, f: FormData): Promise<NewSiteState> {
  try {
    const name = text(f, "name");
    const r = await inTenant(tenant, (tx, c) =>
      createPluginSite(tx, c, { name, siteUrl: text(f, "url"), budgetId: text(f, "budget") || null, allowDecisions: f.get("decide") === "on" }),
    );
    revalidatePath(`/app/${tenant}/wordpress`);
    return { key: r.key, name: name.trim() };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

export async function changeSite(tenant: string, f: FormData) {
  try {
    await inTenant(tenant, (tx, c) => updatePluginSite(tx, c, text(f, "site"), { budgetId: text(f, "budget") || null, allowDecisions: f.get("decide") === "on" }));
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note: "Saved." });
}

export async function removeSite(tenant: string, f: FormData) {
  try {
    await inTenant(tenant, (tx, c) => revokePluginSite(tx, c, text(f, "site")));
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note: "That site is disconnected. Its key no longer works." });
}

/** Stripe Checkout for the Pro plugin: yearly, one unit per site. */
export async function buyPro(tenant: string, f: FormData) {
  const s = stripe();
  if (!s) back(tenant, { error: "Billing is not set up yet." });
  const { userId } = await requireUser();
  let url = "";
  try {
    await limitSignedInKind(userId, "checkout");
    const sites = Number.parseInt(text(f, "sites"), 10);
    url = await startCheckout(sql(), { userId, tenantId: tenant }, s!, { plan: "plugin_pro", interval: "year", appUrl: appUrl(), sites, returnPath: "wordpress" });
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  redirect(url);
}
