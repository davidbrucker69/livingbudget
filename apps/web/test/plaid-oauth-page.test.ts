import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const h = vi.hoisted(() => ({
  user: "11111111-1111-4111-8111-111111111111" as string | null,
  mfa: "ok",
  role: "owner",
  member: true,
  jar: new Map<string, string>(),
  options: new Map<string, Record<string, unknown>>(),
  create: vi.fn(),
  finish: vi.fn(),
  relink: vi.fn(),
}));

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TENANT = "33333333-3333-4333-8333-333333333333";
const CONNECTION = "44444444-4444-4444-8444-444444444444";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => h.jar.has(name) ? { name, value: h.jar.get(name)! } : undefined,
    set: (name: string, value: string, opts: Record<string, unknown>) => {
      h.options.set(name, opts);
      if (opts.maxAge === 0) h.jar.delete(name);
      else h.jar.set(name, value);
    },
    delete: (name: string) => { h.jar.delete(name); },
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error("REDIRECT " + to); },
  notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("@livingbudget/core", async () => {
  class LbError extends Error {
    constructor(readonly code: string, message: string) { super(message); }
  }
  return {
    LbError,
    bankMfaState: async () => h.mfa,
    canEditBudget: (c: { role: string }) => ["owner", "co_owner", "editor"].includes(c.role),
    myTenants: async () => h.member ? [{ tenantId: TENANT, role: h.role, name: "Home", mode: "personal" }] : [],
    bankLinkToken: h.create,
    portalUrl: vi.fn(), startCheckout: vi.fn(),
  };
});
vi.mock("@/lib/rate-limit", () => ({ limitSignedInKind: async () => {} }));
vi.mock("@/lib/server", async () => {
  const { LbError } = await import("@livingbudget/core");
  return {
    SESSION_COOKIE: "lb_session",
    sql: () => ({}),
    messageOf: (e: Error) => e.message,
    requireUser: async (next?: string) => {
      if (!h.user) throw new Error("REDIRECT /signin" + (next ? "?next=" + encodeURIComponent(next) : ""));
      return { userId: h.user, token: "session" };
    },
    inTenant: async (_tenant: string, work: (tx: unknown, c: unknown) => unknown) => {
      if (!h.member) throw new LbError("NOT_FOUND", "not found");
      return work({}, { role: h.role, features: new Set(["bank_link"]) });
    },
  };
});
vi.mock("../app/app/[tenant]/money-actions", async (original) => ({
  ...(await original<typeof import("../app/app/[tenant]/money-actions")>()),
  finishLink: h.finish,
  finishRelink: h.relink,
}));

import PlaidReturnPage from "../app/plaid/oauth-return/page";
import { completePlaidReturn, clearPlaidLink } from "../app/plaid/oauth-return/actions";
import { linkToken } from "../app/app/[tenant]/money-actions";
import { PLAID_PENDING_COOKIE, readPendingPlaid, savePendingPlaid } from "../lib/plaid-oauth";

function tree(node: unknown): string {
  return JSON.stringify(node, (_k, v) => typeof v === "function" ? "[function]" : v) ?? "";
}
function findResume(node: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findResume(n);
      if (f) return f;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  const props = (node as ReactElement<Record<string, unknown>>).props;
  if (!props) return null;
  if (typeof props.token === "string") return props;
  return findResume(props.children);
}
const open = (query: Record<string, string> = { oauth_state_id: "state-1" }) =>
  PlaidReturnPage({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  vi.stubEnv("LB_SEAL_KEY", "ab".repeat(32));
  vi.stubEnv("APP_URL", "https://livingbudget.com");
  vi.stubEnv("PLAID_ENV", "production");
  vi.stubEnv("PLAID_CLIENT_ID", "test-client");
  vi.stubEnv("PLAID_SECRET", "test-secret");
  vi.stubEnv("PLAID_REDIRECT_URI", "");
  h.user = USER;
  h.mfa = "ok";
  h.role = "owner";
  h.member = true;
  h.jar.clear();
  h.options.clear();
  vi.clearAllMocks();
  h.create.mockResolvedValue("link-production-private");
  h.finish.mockResolvedValue({ note: "Linked 1 account." });
  h.relink.mockResolvedValue({ note: "The bank is working again." });
});
afterEach(() => vi.unstubAllEnvs());

describe("starting a Plaid link", () => {
  it("passes the redirect and stores an encrypted HttpOnly cookie before returning the token", async () => {
    const r = await linkToken(TENANT);
    expect(h.create.mock.calls[0]![2]).toMatchObject({ redirectUri: "https://livingbudget.com/plaid/oauth-return" });
    const cookie = h.jar.get(PLAID_PENDING_COOKIE)!;
    expect(cookie).toBeTruthy();
    expect(cookie).not.toContain("link-production-private");
    expect(h.options.get(PLAID_PENDING_COOKIE)).toMatchObject({ httpOnly: true, sameSite: "lax" });
    expect(readPendingPlaid(cookie, USER)).toMatchObject({ status: "ok", link: { id: r.pendingId, tenant: TENANT, token: r.token } });
  });

  it("does not create a token without two-step sign in", async () => {
    h.mfa = "signin";
    expect(await linkToken(TENANT)).toHaveProperty("error");
    expect(h.create).not.toHaveBeenCalled();
    expect(h.jar.size).toBe(0);
  });

  it("keeps the old flow in sandbox", async () => {
    vi.stubEnv("PLAID_ENV", "sandbox");
    h.jar.set(PLAID_PENDING_COOKIE, savePendingPlaid({ userId: USER, tenant: TENANT, token: "old" }));
    expect(await linkToken(TENANT)).toEqual({ token: "link-production-private" });
    expect(h.create.mock.calls[0]![2]).not.toHaveProperty("redirectUri");
    expect(h.jar.has(PLAID_PENDING_COOKIE)).toBe(false);
  });
});

describe("Plaid return page", () => {
  it("sends a signed out visitor to sign in and back", async () => {
    h.user = null;
    await expect(open()).rejects.toThrow("REDIRECT /signin?next=" + encodeURIComponent("/plaid/oauth-return?oauth_state_id=state-1"));
  });

  it.each(["enroll", "signin"])("requires two-step sign in (%s)", async (state) => {
    await linkToken(TENANT);
    h.mfa = state;
    await expect(open()).rejects.toThrow("REDIRECT /bank-two-step?" + new URLSearchParams({
      tenant: TENANT,
      plaidReturn: "/plaid/oauth-return?oauth_state_id=state-1",
    }).toString());
    h.jar.clear();
    await expect(open()).rejects.toThrow("REDIRECT /bank-two-step?");
  });

  it("resumes with the same Link token after both checks", async () => {
    const r = await linkToken(TENANT);
    expect(findResume(await open())).toMatchObject({ id: r.pendingId, token: "link-production-private" });
  });

  it("shows a plain message and a link back when the token is missing or expired", async () => {
    const missing = tree(await open());
    expect(missing).toContain("could not be found or has expired");
    expect(missing).toContain("/app/" + TENANT + "/banks");

    h.jar.set(PLAID_PENDING_COOKIE, savePendingPlaid({ userId: USER, tenant: TENANT, token: "link-old" }, Date.now() - 5 * 3600_000));
    const expired = tree(await open());
    expect(expired).toContain("This bank sign in has expired");
    expect(expired).toContain("/app/" + TENANT + "/banks");
    expect(expired).not.toContain("link-old");
  });

  it("does not give one user another user's Link token or open a budget they left", async () => {
    await linkToken(TENANT);
    h.user = OTHER;
    expect(findResume(await open())).toBeNull();
    expect(tree(await open())).not.toContain("link-production-private");

    h.user = USER;
    h.member = false;
    const gone = await open();
    expect(findResume(gone)).toBeNull();
    expect(tree(gone)).toContain("This budget could not be found");
  });

  it("does not resume for a viewer", async () => {
    await linkToken(TENANT);
    h.role = "viewer";
    expect(findResume(await open())).toBeNull();
  });
});

describe("finishing the Plaid return", () => {
  it("exchanges a new bank link, clears the cookie and returns to Linked banks", async () => {
    const r = await linkToken(TENANT);
    const result = await completePlaidReturn(r.pendingId!, "public-production-test");
    expect(h.finish).toHaveBeenCalledWith(TENANT, "public-production-test");
    expect(result.destination).toBe("/app/" + TENANT + "/banks?" + new URLSearchParams({ note: "Linked 1 account." }));
    expect(h.jar.has(PLAID_PENDING_COOKIE)).toBe(false);
    expect(await completePlaidReturn(r.pendingId!, "public-production-test")).toEqual({ expired: true });
    expect(h.finish).toHaveBeenCalledTimes(1);
  });

  it("finishes signing in again to an existing bank", async () => {
    const r = await linkToken(TENANT, CONNECTION);
    await completePlaidReturn(r.pendingId!, "public-production-test");
    expect(h.relink).toHaveBeenCalledWith(TENANT, CONNECTION);
    expect(h.finish).not.toHaveBeenCalled();
  });

  it("refuses completion without two-step sign in, for another user, or after expiry", async () => {
    const r = await linkToken(TENANT);
    h.mfa = "signin";
    expect(await completePlaidReturn(r.pendingId!, "public-test")).toHaveProperty("error");
    h.mfa = "ok";
    h.user = OTHER;
    expect(await completePlaidReturn(r.pendingId!, "public-test")).toEqual({ expired: true });
    h.user = USER;
    h.jar.set(PLAID_PENDING_COOKIE, savePendingPlaid({ userId: USER, tenant: TENANT, token: "old" }, Date.now() - 5 * 3600_000));
    expect(await completePlaidReturn(r.pendingId!, "public-test")).toEqual({ expired: true });
    expect(h.finish).not.toHaveBeenCalled();
  });

  it("does not let an older attempt clear a newer one", async () => {
    const first = await linkToken(TENANT);
    const second = await linkToken(TENANT);
    await clearPlaidLink(first.pendingId!);
    expect(readPendingPlaid(h.jar.get(PLAID_PENDING_COOKIE), USER)).toMatchObject({ status: "ok", link: { id: second.pendingId } });
    await clearPlaidLink(second.pendingId!);
    expect(h.jar.has(PLAID_PENDING_COOKIE)).toBe(false);
  });
});
