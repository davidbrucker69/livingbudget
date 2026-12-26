import type { ReactNode } from "react";
import { currentAdmin, requireAdmin } from "@/lib/admin";
import { AdminSignIn, type AdminSignInQuery } from "./sign-in";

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
    const q = (searchParams ? await searchParams : {}) as AdminSignInQuery;
    return { signIn: <AdminSignIn next={page} q={q} /> };
  }
  return { ctx: await requireAdmin(page, target, detail) };
}
