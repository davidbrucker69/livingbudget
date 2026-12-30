import { afterEach, describe, expect, it, vi } from "vitest";
import { Plaid, seal } from "@livingbudget/connectors";
import { plaidRedirectUri, plaidReturnPath, readPendingPlaid, savePendingPlaid } from "../lib/plaid-oauth";
import config from "../next.config";

const KEY = "ab".repeat(32);
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TENANT = "33333333-3333-4333-8333-333333333333";
const CONNECTION = "44444444-4444-4444-8444-444444444444";
const LIVE = "https://livingbudget.com/plaid/oauth-return";

afterEach(() => vi.restoreAllMocks());

describe("Plaid redirect settings", () => {
  it("uses the live return address in production", () => {
    expect(plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "https://livingbudget.com" })).toBe(LIVE);
    expect(plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "https://livingbudget.com/" })).toBe(LIVE);
  });

  it.each([
    {},
    { APP_URL: "https://livingbudget.com", PLAID_ENV: "sandbox" },
    { APP_URL: "https://livingbudget.com" },
    { APP_URL: "http://localhost:3000", PLAID_ENV: "production" },
    { APP_URL: "https://staging.example.test", PLAID_ENV: "production" },
    { APP_URL: "https://livingbudget.com.example.test", PLAID_ENV: "production" },
    { RAILWAY_PUBLIC_DOMAIN: "example.up.railway.app", PLAID_ENV: "production" },
  ])("leaves the redirect off without a registered default: %j", (env) => {
    expect(plaidRedirectUri(env)).toBeUndefined();
  });

  it("allows another environment to opt in on its own address, and allows turning it off", () => {
    expect(plaidRedirectUri({ PLAID_ENV: "sandbox", APP_URL: "http://localhost:3000", PLAID_REDIRECT_URI: "http://localhost:3000/plaid/oauth-return" })).toBe("http://localhost:3000/plaid/oauth-return");
    expect(plaidRedirectUri({ PLAID_ENV: "sandbox", APP_URL: "https://staging.example.test", PLAID_REDIRECT_URI: "https://staging.example.test/plaid/oauth-return" })).toBe("https://staging.example.test/plaid/oauth-return");
    expect(plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "https://livingbudget.com", PLAID_REDIRECT_URI: "off" })).toBeUndefined();
  });

  it.each([
    "https://evil.example.test/plaid/oauth-return",
    LIVE + "?next=/",
    LIVE + "#x",
    "https://livingbudget.com/other",
    "javascript:alert(1)",
  ])("ignores an override that is not this site's return page: %s", (override) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "https://livingbudget.com", PLAID_REDIRECT_URI: override })).toBeUndefined();
  });

  it("refuses plain http in Plaid production", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "http://localhost:3000", PLAID_REDIRECT_URI: "http://localhost:3000/plaid/oauth-return" })).toBeUndefined();
  });

  it("sends the redirect to Plaid for new links and for signing in again", async () => {
    const bodies: Record<string, unknown>[] = [];
    const plaid = new Plaid({
      clientId: "test-client",
      secret: "test-secret",
      env: "sandbox",
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(init.body ?? "{}") as Record<string, unknown>);
        return { ok: true, status: 200, json: async () => ({ link_token: "link-sandbox-test" }) };
      },
    });
    const redirectUri = plaidRedirectUri({ PLAID_ENV: "production", APP_URL: "https://livingbudget.com" });
    await plaid.linkToken({ clientUserId: TENANT, redirectUri });
    await plaid.linkToken({ clientUserId: TENANT, redirectUri, accessToken: "access-sandbox-test" });
    await plaid.linkToken({ clientUserId: TENANT });
    expect(bodies[0]!.redirect_uri).toBe(LIVE);
    expect(bodies[1]!.redirect_uri).toBe(LIVE);
    expect(bodies[1]!.access_token).toBe("access-sandbox-test");
    expect(bodies[2]).not.toHaveProperty("redirect_uri");
  });
});

describe("pending Plaid link", () => {
  it("keeps the token encrypted and tied to the user", () => {
    const value = savePendingPlaid({ userId: USER, tenant: TENANT, token: "link-production-private" }, 1000, KEY);
    expect(value).not.toContain("link-production-private");
    expect(readPendingPlaid(value, USER, 2000, KEY)).toMatchObject({ status: "ok", link: { userId: USER, tenant: TENANT, token: "link-production-private" } });
    expect(readPendingPlaid(value, OTHER, 2000, KEY)).toEqual({ status: "missing" });
  });

  it("expires after four hours, or thirty minutes for signing in again", () => {
    const a = savePendingPlaid({ userId: USER, tenant: TENANT, token: "link-a" }, 1000, KEY);
    const b = savePendingPlaid({ userId: USER, tenant: TENANT, token: "link-b", connectionId: CONNECTION }, 1000, KEY);
    expect(readPendingPlaid(a, USER, 1000 + 4 * 3600_000 - 1, KEY).status).toBe("ok");
    expect(readPendingPlaid(a, USER, 1000 + 4 * 3600_000, KEY)).toEqual({ status: "expired", tenant: TENANT });
    expect(readPendingPlaid(b, USER, 1000 + 30 * 60_000 - 1, KEY)).toMatchObject({ status: "ok", link: { connectionId: CONNECTION } });
    expect(readPendingPlaid(b, USER, 1000 + 30 * 60_000, KEY)).toEqual({ status: "expired", tenant: TENANT });
  });

  it("treats missing, changed or differently sealed values as missing", () => {
    const value = savePendingPlaid({ userId: USER, tenant: TENANT, token: "link-a" }, 1000, KEY);
    expect(readPendingPlaid(undefined, USER, 1000, KEY)).toEqual({ status: "missing" });
    expect(readPendingPlaid("broken", USER, 1000, KEY)).toEqual({ status: "missing" });
    expect(readPendingPlaid(value, USER, 1000, "cd".repeat(32))).toEqual({ status: "missing" });
    expect(readPendingPlaid(seal(JSON.stringify({ userId: USER }), "plaid_access_token", KEY), USER, 1000, KEY)).toEqual({ status: "missing" });
  });

  it("only resumes the Plaid return page after two-step sign in", () => {
    expect(plaidReturnPath("/plaid/oauth-return?oauth_state_id=abc")).toBe("/plaid/oauth-return?oauth_state_id=abc");
    for (const bad of [undefined, "https://evil.example.test", "//evil.example.test", "/app", "/plaid/oauth-return.evil", "/plaid/oauth-return?x=\n", ["/plaid/oauth-return"]]) {
      expect(plaidReturnPath(bad)).toBeNull();
    }
  });
});

describe("Plaid return page headers", () => {
  it("allows Plaid Link and does not cache the return page", async () => {
    const rules = await config.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const csp = all.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://cdn.plaid.com");
    expect(csp).toContain("frame-src https://cdn.plaid.com https://*.plaid.com");
    expect(csp).toContain("connect-src 'self' https://cdn.plaid.com https://*.plaid.com");
    expect(csp).toContain("frame-ancestors 'none'");
    const own = rules.find((r) => r.source === "/plaid/oauth-return")!;
    expect(own.headers).toEqual(expect.arrayContaining([
      { key: "Cache-Control", value: "no-store, private" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ]));
  });
});
