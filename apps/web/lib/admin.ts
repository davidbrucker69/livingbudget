import "server-only";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { adminLog, centralTime, resolveAdminCookie, type AdminCtx } from "@livingbudget/core";
import { sql } from "./server";

// The owner back office (/admin). Admin sign in is by emailed code only (12/26/2026): open
// /admin, type an admin email (ADMIN_EMAILS), get a one-time code by email, enter it, and the
// lb_admin cookie opens the admin area. No user account or password is needed. Anyone without
// a live admin cookie sees the admin sign in page, never a redirect to the normal sign in.

export const ADMIN_COOKIE = "lb_admin";
/** Ties a code to the browser that asked for it, until the code is entered. */
export const ADMIN_BROWSER_COOKIE = "lb_admin_browser";

/** The admin context for this request without auditing it (for actions, which audit themselves). */
export async function adminCtx(_next = "/admin"): Promise<AdminCtx> {
  const admin = (await cookies()).get(ADMIN_COOKIE)?.value;
  const ctx = admin ? await resolveAdminCookie(sql(), admin) : null;
  // Actions only run from admin pages, which show the sign in page without a live cookie.
  if (!ctx) notFound();
  return ctx!;
}

/** The live admin for this request, or null. */
export async function currentAdmin(): Promise<AdminCtx | null> {
  const admin = (await cookies()).get(ADMIN_COOKIE)?.value;
  return admin ? resolveAdminCookie(sql(), admin) : null;
}

/** The admin context for a page, with the page view in the admin audit log. */
export async function requireAdmin(page: string, target: { type: string; id: string } | null = null, detail: Record<string, string | number> | null = null): Promise<AdminCtx> {
  const ctx = await adminCtx(page);
  await adminLog(ctx, "admin.view", target ?? { type: "page", id: page }, detail);
  return ctx;
}

/** Only a path inside /admin may be the place to land after sign in. */
export function safeAdminNext(next: unknown): string {
  const v = typeof next === "string" ? next : "";
  if (!/^\/admin(\/[A-Za-z0-9_\-./]*)?$/.test(v) || v.includes("//") || v.startsWith("/admin/verify") || v.startsWith("/admin/sign-in")) return "/admin";
  return v;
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

/** A Stripe dashboard page, in test or live mode to match the server's key. */
export function stripeUrl(path: string): string {
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const test = /^(sk|rk)_test_/.test(key);
  return `https://dashboard.stripe.com/${test ? "test/" : ""}${path}`;
}

/** The Stripe dashboard page for a customer. */
export const stripeCustomerUrl = (customerId: string) => stripeUrl(`customers/${encodeURIComponent(customerId)}`);
