"use server";

import { redirect } from "next/navigation";
import { setAlertSettings, setCategoryAlert, setNoticePref } from "@livingbudget/core";
import { inTenant, messageOf } from "@/lib/server";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");
const back = (tenant: string, q: Record<string, string>) => redirect(`/app/${tenant}/alerts?${new URLSearchParams(q).toString()}`);

export async function saveAlertSettings(tenant: string, f: FormData) {
  try {
    await inTenant(tenant, (tx, c) => setAlertSettings(tx, c, { enabled: f.get("enabled") === "on", thresholdPct: Number(text(f, "threshold")) }));
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note: "Alerts saved." });
}

export async function saveCategoryAlert(tenant: string, f: FormData) {
  try {
    await inTenant(tenant, (tx, c) => setCategoryAlert(tx, c, text(f, "category"), text(f, "choice")));
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note: "Saved." });
}

export async function saveNoticePref(tenant: string, f: FormData) {
  try {
    await inTenant(tenant, (tx, c) => setNoticePref(tx, c, text(f, "kind"), text(f, "on") === "1"));
  } catch (e) {
    back(tenant, { error: messageOf(e) });
  }
  back(tenant, { note: "Your email choice is saved." });
}
