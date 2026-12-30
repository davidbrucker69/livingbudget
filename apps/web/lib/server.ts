import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { postgres, withTenant, type Sql, type Tx } from "@livingbudget/db";
import { callerIn, LbError, resolveSession, tenantNeedsBankMfa, tokenHash, type Caller } from "@livingbudget/core";

// One pool per server process. DATABASE_URL connects as a login in the lb_app role, which
// row level security always applies to.
const g = globalThis as unknown as { lbSql?: Sql };
export function sql(): Sql {
  if (!g.lbSql) {
    const url = process.env.DATABASE_URL ?? appUrlFromOwner();
    if (!url) throw new Error("Set DATABASE_URL, or DATABASE_OWNER_URL with LB_APP_PASSWORD");
    g.lbSql = postgres(url, { max: 10, types: { bigint: postgres.BigInt } }) as unknown as Sql;
  }
  return g.lbSql;
}

/** On Railway: the owner's address with the app login (lb_web, made by the deploy step) put in. */
function appUrlFromOwner(): string | null {
  const owner = process.env.DATABASE_OWNER_URL;
  const password = process.env.LB_APP_PASSWORD;
  if (!owner || !password) return null;
  const u = new URL(owner);
  u.username = "lb_web";
  u.password = password;
  return u.toString();
}

export const SESSION_COOKIE = "lb_session";

export async function setSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 14 * 86_400,
  });
}

/** A path on this site to come back to after signing in; anything else is dropped. */
export const safeNext = (raw: unknown): string | null =>
  typeof raw === "string" && /^\/(?!\/)/.test(raw) && !raw.includes("\\") && raw.length <= 2000 ? raw : null;

/** The signed in login, or a trip to sign in (and back to `next` after). */
export async function requireUser(next?: string): Promise<{ userId: string; token: string }> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const s = token ? await resolveSession(sql(), token) : null;
  const back = next ? safeNext(next) : null;
  if (!s || !token) redirect(back ? `/signin?next=${encodeURIComponent(back)}` : "/signin");
  // Server actions send Next-Action. Page loads do not, so browsing is not counted.
  // Cron and webhook routes never call requireUser.
  if ((await headers()).get("next-action")) {
    const { limitSignedInAction } = await import("./rate-limit");
    try {
      await limitSignedInAction(s.userId);
    } catch (e) {
      if (e instanceof LbError && e.code === "LOCKED") redirect(`/app?error=${encodeURIComponent(e.message)}`);
      throw e;
    }
  }
  return { userId: s.userId, token };
}

/** Run work as the signed in login inside one of their tenants. */
export async function inTenant<T>(tenantId: string, work: (tx: Tx, c: Caller) => Promise<T>): Promise<T> {
  const { userId, token } = await requireUser();
  // Enforced where the data is read: pages, server actions and downloads all use it.
  const result = await withTenant(sql(), { tenantId, userId }, async (tx) => {
    const c = await callerIn(tx, userId, tenantId);
    if (await tenantNeedsBankMfa(tx)) {
      const [m] = await tx`SELECT lb_bank_mfa_state(${tokenHash(token)}) AS s`;
      if (m?.s !== "ok") return { blocked: true as const };
    }
    return { blocked: false as const, value: await work(tx, c) };
  });
  if (result.blocked) return redirect("/bank-two-step?tenant=" + encodeURIComponent(tenantId));
  return result.value;
}

/** A plain message for a form: an LbError's own words, anything else a general one. */
export function messageOf(e: unknown): string {
  if (e instanceof LbError) return e.message;
  console.error(e);
  return "Something went wrong. Try again.";
}

/** The household's today, as YYYY-MM-DD in its time zone. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
