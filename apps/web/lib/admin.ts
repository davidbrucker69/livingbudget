import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { adminEmailOf, adminLog, centralTime, resolveAdmin, type AdminCtx } from "@livingbudget/core";
import { requireUser, sql } from "./server";

// The owner back office (/admin). Anyone not on ADMIN_EMAILS gets the site's normal not found
// page, so the back office is invisible to them. Allowlisted logins then pass a one-time
// emailed code, which sets the lb_admin cookie (path /admin, same-site strict).

export const ADMIN_COOKIE = "lb_admin";

/** A signed in, allowlisted login; anyone else gets not found. */
export async function requireAdminLogin(next = "/admin"): Promise<{ userId: string; token: string; email: string }> {
  const { userId, token } = await requireUser(next);
  const email = await adminEmailOf(sql(), userId);
  if (!email) notFound();
  return { userId, token, email: email! };
}

/** The admin context for this request without auditing it (for actions, which audit themselves). */
export async function adminCtx(next = "/admin"): Promise<AdminCtx> {
  const { token } = await requireAdminLogin(next);
  const admin = (await cookies()).get(ADMIN_COOKIE)?.value;
  const ctx = admin ? await resolveAdmin(sql(), admin, token) : null;
  if (!ctx) redirect("/admin/verify");
  return ctx!;
}

/** The admin context for a page, with the page view in the admin audit log. */
export async function requireAdmin(page: string, target: { type: string; id: string } | null = null, detail: Record<string, string | number> | null = null): Promise<AdminCtx> {
  const ctx = await adminCtx(page);
  await adminLog(ctx, "admin.view", target ?? { type: "page", id: page }, detail);
  return ctx;
}

const PLANS: Record<string, string> = {
  free: "Free",
  personal_paid: "Personal",
  business_paid: "Business Single Entity",
  business_multi: "Business Multi-Entity",
  plugin_pro: "WordPress Pro",
  partner: "Partner",
};
export const planName = (plan: string | null | undefined) => (plan && PLANS[plan]) || "Free";

export const when = (d: Date | null | undefined) => (d ? centralTime(d) : "Never");

/** The Stripe dashboard page for a customer, in test or live mode to match the server's key. */
export function stripeCustomerUrl(customerId: string): string {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const test = /^(sk|rk)_test_/.test(key);
  return `https://dashboard.stripe.com/${test ? "test/" : ""}customers/${encodeURIComponent(customerId)}`;
}
