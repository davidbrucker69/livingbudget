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
  | "multi_entity"
  | "assistant_connector"
  | "alerts"
  | "payoff_forecast";

// The assistant connector is on for every plan: through it a tool only does what the plan
// already allows in the app (connector scope, 12/17/2026). A feature switch can turn it off.
const FREE: Feature[] = ["manual_setup", "file_import", "checkup", "versions", "locked_commitments", "assistant_connector"];
// Alerts and notices are Paid (spec feature table). So are the payoff comparison and the 12 month
// forecast; Free sees this month and next (12/26/2026).
// The wizard, recording debts, saving a payoff order and its debt-free date are on every plan
// (12/25/2026).
const PERSONAL: Feature[] = [...FREE, "bank_link", "scheduled_reviews", "explanations", "shared_members", "alerts", "payoff_forecast"];
const BUSINESS: Feature[] = [...PERSONAL, "business_budget"];

/** What each plan opens. Entitlements are the only source of truth; a feature switch can still turn one off. */
export const PLAN_FEATURES: Readonly<Record<Plan, ReadonlySet<Feature>>> = {
  free: new Set(FREE),
  personal_paid: new Set(PERSONAL),
  business_paid: new Set(BUSINESS),
  business_multi: new Set([...BUSINESS, "multi_entity"]),
  // The Pro plugin (spec 4.2): business budgets, scheduled checkups and explanations; no bank
  // linking or shared members, which stay with the Personal and Business plans.
  plugin_pro: new Set([...FREE, "scheduled_reviews", "explanations", "business_budget"]),
  partner: new Set(BUSINESS),
};

export interface Caller {
  /** The person acting, or null for a scheduled process (see `process`). */
  userId: string | null;
  /** Set only for work no person started, such as a scheduled checkup. */
  process?: string;
  tenantId: string;
  role: Role;
  plan: Plan;
  features: ReadonlySet<Feature>;
  /** Set when the person acts through an AI assistant connection rather than the app. */
  assistant?: { connectionId: string; clientName: string; scopes: readonly string[] };
  /** Set when the person's site key acts from a WordPress site (the plugin). */
  site?: { siteId: string; name: string; allowDecisions: boolean };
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

/**
 * Decisions (accept, edit, decline) are only ever a person's, made in Living Budget itself.
 * An assistant acting for the person can ask for a decision but never make one.
 */
export function requirePerson(c: Caller): asserts c is Caller & { userId: string } {
  if (!c.userId) throw forbidden("Only a person can decide this.");
  if (c.assistant) throw forbidden("Decisions are confirmed in Living Budget, not through an assistant.");
  // A WordPress site decides only when its owner turned that on for the site (Dave, 12/18/2026).
  if (c.site && !c.site.allowDecisions) throw forbidden("Decisions for this site are made in Living Budget.");
}

/**
 * The caller for a scheduled process inside a tenant: the tenant's plan and switches, owner
 * reach for running a review, and no person, so it can never accept or decline anything.
 */
export async function processCaller(tx: Tx, tenantId: string, process: string): Promise<Caller> {
  const [e] = await tx`SELECT plan, status FROM entitlements WHERE tenant_id = ${tenantId}`;
  const plan = (e && e.status !== "canceled" && e.status !== "paused" ? e.plan : "free") as Plan;
  const off = await tx`SELECT feature FROM feature_switches WHERE tenant_id = ${tenantId} AND NOT enabled`;
  const features = new Set(PLAN_FEATURES[plan]);
  for (const r of off) features.delete(r.feature as Feature);
  return { userId: null, process, tenantId, role: "owner", plan, features };
}

export function requireEdit(c: Caller): void {
  if (!canEditBudget(c)) throw forbidden("Only an owner or editor can change the budget.");
}
