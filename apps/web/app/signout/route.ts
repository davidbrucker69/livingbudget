import { cookies } from "next/headers";
import { resolveSession, signOut } from "@livingbudget/core";
import { ADMIN_COOKIE } from "@/lib/admin";
import { SESSION_COOKIE, sql } from "@/lib/server";
import { PLAID_PENDING_COOKIE } from "@/lib/plaid-oauth";

export const dynamic = "force-dynamic";

const to = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

/**
 * Sign out of this browser. A plain address rather than a server action, because action ids
 * change with every deploy: a page left open (or an installed app left running) across a
 * deploy would send an id the server no longer knows, and the button would do nothing.
 */
export async function POST(req: Request) {
  // Only our own pages may sign someone out. Browsers too old to send this header pass.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return to("/account");
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const session = token ? await resolveSession(sql(), token) : null;
  if (session && token) await signOut(sql(), session.userId, token);
  jar.delete(SESSION_COOKIE);
  jar.delete(PLAID_PENDING_COOKIE);
  jar.delete({ name: ADMIN_COOKIE, path: "/admin" });
  return to("/signin?signedout=1");
}

/** Opening the address never signs anyone out by itself (links get prefetched); it shows the button. */
export const GET = () => to("/account");
