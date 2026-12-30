import "server-only";
import { cookies } from "next/headers";
import { PLAID_COOKIE_SECONDS, PLAID_PENDING_COOKIE, readPendingPlaid, savePendingPlaid, type PendingPlaidLink } from "./plaid-oauth";

const options = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});

export async function storePlaidCookie(input: { userId: string; tenant: string; token: string; connectionId?: string }) {
  const value = savePendingPlaid(input);
  const pending = readPendingPlaid(value, input.userId);
  (await cookies()).set(PLAID_PENDING_COOKIE, value, { ...options(), maxAge: PLAID_COOKIE_SECONDS });
  return pending.status === "ok" ? pending.link.id : undefined;
}

export async function pendingPlaidCookie(userId: string) {
  return readPendingPlaid((await cookies()).get(PLAID_PENDING_COOKIE)?.value, userId);
}

/** Remove only the matching attempt, so an older tab cannot remove a newer one. */
export async function clearPlaidCookie(userId: string, id: string) {
  const jar = await cookies();
  const raw = jar.get(PLAID_PENDING_COOKIE)?.value;
  if (!raw) return;
  // Check against time zero to also remove an expired attempt with the same id.
  const p = readPendingPlaid(raw, userId, 0);
  if (p.status === "ok" && (p.link as PendingPlaidLink).id === id) {
    jar.set(PLAID_PENDING_COOKIE, "", { ...options(), maxAge: 0 });
  }
}
