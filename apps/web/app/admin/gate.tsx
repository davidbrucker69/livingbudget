import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { currentAdmin, requireAdmin } from "@/lib/admin";
import { AdminSignIn, type AdminSignInQuery } from "./sign-in";

/** Sign-in lives on /admin (and the old /admin/verify step). Other admin pages 404 without a live cookie. */
const ADMIN_SIGN_IN_PAGES = new Set(["/admin", "/admin/verify"]);

type Target = { type: string; id: string } | null;

/**
 * For an admin page: the admin context when the lb_admin cookie is live, or the rendered
 * admin sign in page when it is not. Pages do: const a = await adminPage(...); if ("signIn" in a) return a.signIn;
 */
export async function adminPage(
  page: string,
  searchParams: Promise<object> | undefined,
  target: Target = null,
  detail: Record<string, string | number> | null = null,
): Promise<{ ctx: Awaited<ReturnType<typeof requireAdmin>> } | { signIn: ReactNode }> {
  if (!(await currentAdmin())) {
    // /admin itself stays reachable so an admin can ask for a code. Hiding that page
    // would lock every admin out after the cookie ends.
    if (!ADMIN_SIGN_IN_PAGES.has(page)) notFound();
    const q = (searchParams ? await searchParams : {}) as AdminSignInQuery;
    return { signIn: <AdminSignIn next={page} q={q} /> };
  }
  return { ctx: await requireAdmin(page, target, detail) };
}
