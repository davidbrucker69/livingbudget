import type { Tx } from "@livingbudget/db";
import { forbidden, notFound } from "./errors.js";

export type Role = "owner" | "co_owner" | "editor" | "contributor" | "viewer";
export type Plan = "free" | "personal_paid" | "business_paid" | "business_multi" | "plugin_pro" | "partner";
export type Feature =
  | "manual_setup"
  | "file_import"
  | "checkup"
  | "versions"
  | "locked_commitments"
  | "bank_link"
  | "scheduled_reviews"
  | "explanations"
  | "shared_members"
  | "business_budget"
  | "multi_entity";

const FREE: Feature[] = ["manual_setup", "file_import", "checkup", "versions", "locked_commitments"];
const PERSONAL: Feature[] = [...FREE, "bank_link", "scheduled_reviews", "explanations", "shared_members"];
const BUSINESS: Feature[] = [...PERSONAL, "business_budget"];

/** What each plan opens. Entitlements are the only source of truth; a feature switch can still turn one off. */
export const PLAN_FEATURES: Readonly<Record<Plan, ReadonlySet<Feature>>> = {
  free: new Set(FREE),
  personal_paid: new Set(PERSONAL),
  business_paid: new Set(BUSINESS),
  business_multi: new Set([...BUSINESS, "multi_entity"]),
  plugin_pro: new Set(BUSINESS),
  partner: new Set(BUSINESS),
};

export interface Caller {
  userId: string;
  tenantId: string;
  role: Role;
  plan: Plan;
  features: ReadonlySet<Feature>;
}

/** The caller inside a tenant: their membership, the plan and the switches. Not a member answers not found. */
export async function callerIn(tx: Tx, userId: string, tenantId: string): Promise<Caller> {
  const [m] = await tx`SELECT role FROM user_tenant_memberships WHERE user_id = ${userId} AND tenant_id = ${tenantId} AND active`;
  if (!m) throw notFound("That budget");
  const [e] = await tx`SELECT plan, status FROM entitlements WHERE tenant_id = ${tenantId}`;
  // A canceled or paused paid plan falls back to Free, never to nothing: Free is forever.
  const plan = (e && e.status !== "canceled" && e.status !== "paused" ? e.plan : "free") as Plan;
  const off = await tx`SELECT feature FROM feature_switches WHERE tenant_id = ${tenantId} AND NOT enabled`;
  const features = new Set(PLAN_FEATURES[plan]);
  for (const r of off) features.delete(r.feature as Feature);
  return { userId, tenantId, role: m.role as Role, plan, features };
}

export function requireFeature(c: Caller, f: Feature): void {
  if (!c.features.has(f)) throw notFound();
}

export const canEditBudget = (c: Caller) => c.role === "owner" || c.role === "co_owner" || c.role === "editor";
export const canAddTransactions = (c: Caller) => canEditBudget(c) || c.role === "contributor";

export function requireEdit(c: Caller): void {
  if (!canEditBudget(c)) throw forbidden("Only an owner or editor can change the budget.");
}
