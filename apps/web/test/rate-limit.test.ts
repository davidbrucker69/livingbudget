import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clientIpFromHeaders, ipLimitKey, isRateLimitExempt } from "../lib/client-ip";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("client IP", () => {
  it("uses X-Real-IP and ignores a visitor-written X-Forwarded-For", () => {
    const headers = new Headers({
      "x-real-ip": "198.51.100.20",
      "x-forwarded-for": "203.0.113.9, 198.51.100.20",
    });
    expect(clientIpFromHeaders(headers)).toBe("198.51.100.20");
  });

  it("does not fall back to X-Forwarded-For when X-Real-IP is missing or not an address", () => {
    expect(clientIpFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.9" }))).toBe("unknown");
    expect(clientIpFromHeaders(new Headers({ "x-real-ip": "not-an-ip", "x-forwarded-for": "203.0.113.9" }))).toBe("unknown");
  });
});

describe("unknown address", () => {
  it("does not invent an IP bucket when Railway's header is absent", () => {
    expect(ipLimitKey("unknown")).toBeNull();
    expect(ipLimitKey("198.51.100.20")).toBe("198.51.100.20");
  });
});

describe("limiter wiring", () => {
  it("exempts cron and webhook paths", () => {
    expect(isRateLimitExempt("/api/cron/checkups")).toBe(true);
    expect(isRateLimitExempt("/api/webhooks/stripe")).toBe(true);
    expect(isRateLimitExempt("/api/webhooks/plaid")).toBe(true);
    expect(isRateLimitExempt("/api/webhooks/sendgrid")).toBe(true);
    expect(isRateLimitExempt("/oauth/register")).toBe(false);
    expect(isRateLimitExempt("/api/mcp")).toBe(false);
  });

  it("reads the trusted address, not X-Forwarded-For, in the IP helper", () => {
    const src = read("apps/web/lib/client-ip.ts");
    expect(src).toContain("x-real-ip");
    expect(src).not.toMatch(/headers\.get\(["']x-forwarded-for["']\)/);
  });

  it("keeps cron and Stripe webhook routes off the limiter", () => {
    expect(read("apps/web/app/api/cron/checkups/route.ts")).not.toMatch(/overLimit|limitSignedIn|enforceLimit|takeRateLimit/);
    expect(read("apps/web/app/api/webhooks/stripe/route.ts")).not.toMatch(/overLimit|limitSignedIn|enforceLimit|takeRateLimit/);
    expect(read("apps/web/app/api/webhooks/plaid/route.ts")).not.toMatch(/overLimit|limitSignedIn|enforceLimit|takeRateLimit/);
    expect(read("apps/web/app/api/webhooks/sendgrid/route.ts")).not.toMatch(/overLimit|limitSignedIn|enforceLimit|takeRateLimit/);
  });
});

describe("M2 import auth order", () => {
  it("checks the session and membership before parsing the uploaded file", () => {
    const src = read("apps/web/app/app/[tenant]/actions.ts");
    const fn = src.slice(src.indexOf("export async function importFile"));
    const body = fn.slice(0, fn.indexOf("export async function categorize"));
    expect(body.indexOf("requireUser")).toBeGreaterThan(-1);
    expect(body.indexOf("inTenant")).toBeGreaterThan(-1);
    expect(body.indexOf("previewFile")).toBeGreaterThan(-1);
    expect(body.indexOf("requireUser")).toBeLessThan(body.indexOf("previewFile"));
    expect(body.indexOf("inTenant")).toBeLessThan(body.indexOf("previewFile"));
    expect(body.indexOf("arrayBuffer")).toBeGreaterThan(body.indexOf("requireUser"));
  });
});

describe("M3 manual bank sync role", () => {
  it("requires an editing role in syncNow and finishRelink before syncing", () => {
    const src = read("apps/web/app/app/[tenant]/money-actions.ts");
    const relink = src.slice(src.indexOf("export async function finishRelink"), src.indexOf("export async function syncNow"));
    const sync = src.slice(src.indexOf("export async function syncNow"), src.indexOf("export async function toggleAccountSync"));
    for (const body of [relink, sync]) {
      expect(body).toContain("requireManualBankSync");
      expect(body.indexOf("requireManualBankSync")).toBeLessThan(body.indexOf("syncConnection"));
    }
  });
});
