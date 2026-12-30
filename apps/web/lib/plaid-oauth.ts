import { randomBytes } from "node:crypto";
import { seal, unseal } from "@livingbudget/connectors";

export const PLAID_RETURN_PATH = "/plaid/oauth-return";
export const PLAID_PENDING_COOKIE = "lb_plaid_link";
const PURPOSE = "plaid_pending_link";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keep the expired record for a day so the return page can still name the right budget. */
export const PLAID_COOKIE_SECONDS = 24 * 60 * 60;

/**
 * Plaid refuses to create a Link token when its redirect URI is not registered in the Plaid
 * dashboard. Only the live site using Plaid production sends one by default. Sandbox and local
 * development keep the earlier pop-up flow unless PLAID_REDIRECT_URI opts in to a registered
 * address on the same site. PLAID_REDIRECT_URI=off turns redirects off everywhere.
 */
export function plaidRedirectUri(env: Record<string, string | undefined> = process.env): string | undefined {
  const override = env.PLAID_REDIRECT_URI?.trim();
  if (override === "off") return undefined;

  const set = env.APP_URL;
  const app = set ? set.replace(/\/$/, "") : env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000";
  const expected = `${app}${PLAID_RETURN_PATH}`;
  const production = env.PLAID_ENV === "production";

  if (!override) return production && app === "https://livingbudget.com" ? expected : undefined;

  try {
    const url = new URL(expected);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const secure = url.protocol === "https:" || (!production && local && url.protocol === "http:");
    if (override === expected && secure && !url.username && !url.password && !url.search && !url.hash &&
        url.pathname === PLAID_RETURN_PATH && url.origin === app) return expected;
  } catch {
    // Invalid settings turn redirects off rather than stopping bank linking.
  }
  console.error("PLAID_REDIRECT_URI ignored: it must be APP_URL followed by /plaid/oauth-return");
  return undefined;
}

export interface PendingPlaidLink {
  id: string;
  userId: string;
  tenant: string;
  token: string;
  connectionId?: string;
  expiresAt: number;
}

export type PendingState =
  | { status: "ok"; link: PendingPlaidLink }
  | { status: "expired"; tenant: string }
  | { status: "missing" };

/** Plaid Link tokens last 4 hours, or 30 minutes when used to fix an existing bank link. */
export function savePendingPlaid(input: { userId: string; tenant: string; token: string; connectionId?: string }, now = Date.now(), key?: string): string {
  const link: PendingPlaidLink = {
    id: randomBytes(16).toString("hex"),
    userId: input.userId,
    tenant: input.tenant.toLowerCase(),
    token: input.token,
    ...(input.connectionId ? { connectionId: input.connectionId } : {}),
    expiresAt: now + (input.connectionId ? 30 * 60_000 : 4 * 60 * 60_000),
  };
  return seal(JSON.stringify(link), PURPOSE, key);
}

export function readPendingPlaid(value: string | undefined, userId: string, now = Date.now(), key?: string): PendingState {
  if (!value) return { status: "missing" };
  try {
    const p = JSON.parse(unseal(value, PURPOSE, key)) as Partial<PendingPlaidLink>;
    if (!p || p.userId !== userId || typeof p.id !== "string" || typeof p.tenant !== "string" || !UUID.test(p.tenant) ||
        typeof p.token !== "string" || !p.token || typeof p.expiresAt !== "number" || !Number.isFinite(p.expiresAt) ||
        (p.connectionId !== undefined && (typeof p.connectionId !== "string" || !UUID.test(p.connectionId)))) {
      return { status: "missing" };
    }
    if (now >= p.expiresAt) return { status: "expired", tenant: p.tenant };
    return { status: "ok", link: p as PendingPlaidLink };
  } catch {
    return { status: "missing" };
  }
}

/** Only the Plaid return page may be resumed after two-step sign in. */
export function plaidReturnPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  if (raw === PLAID_RETURN_PATH || raw.startsWith(PLAID_RETURN_PATH + "?")) {
    return raw.includes("\\") || /[\r\n]/.test(raw) ? null : raw;
  }
  return null;
}
