import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ASSISTANT_SCOPES, parseScopes, pkceChallenge, redirectUriOk } from "@livingbudget/core";

const ROOT = resolve(import.meta.dirname, "../../..");

describe("MCP OAuth helpers", () => {
  it("supports all four assistant scopes including transactions:write", () => {
    expect([...ASSISTANT_SCOPES]).toEqual(["budget:read", "checkup:run", "decisions:request", "transactions:write"]);
    expect(parseScopes(null)).toEqual([...ASSISTANT_SCOPES]);
    expect(parseScopes("budget:read transactions:write")).toEqual(["budget:read", "transactions:write"]);
    expect(parseScopes("unknown:scope")).toEqual([...ASSISTANT_SCOPES]);
  });

  it("validates PKCE S256 challenges deterministically", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    // RFC 7636 Appendix B test vector
    expect(pkceChallenge(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("validates OAuth redirect URIs per RFC 8252 / MCP spec", () => {
    expect(redirectUriOk("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectUriOk("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(redirectUriOk("http://localhost:8080/callback")).toBe(true);
    expect(redirectUriOk("http://127.0.0.1:4321/cb")).toBe(true);
    expect(redirectUriOk("http://evil.example.com/cb")).toBe(false);
    expect(redirectUriOk("javascript:alert(1)")).toBe(false);
    expect(redirectUriOk("https://claude.ai/cb#frag")).toBe(false);
  });
});

describe("MCP public page and tool copy rules", () => {
  const files = [
    "apps/web/app/mcp/page.tsx",
    "apps/web/app/mcp/copy-url-button.tsx",
    "apps/web/app/api/mcp/route.ts",
    "packages/mcp/src/index.ts",
  ];

  for (const rel of files) {
    it(`${rel} has zero em/en dashes`, () => {
      const text = readFileSync(resolve(ROOT, rel), "utf8");
      expect(text).not.toMatch(/[\u2014\u2013]/);
    });
  }

  it("public /mcp page shows the live /api/mcp endpoint and avoids forbidden copy", () => {
    const page = readFileSync(resolve(ROOT, "apps/web/app/mcp/page.tsx"), "utf8");
    expect(page).toContain("https://livingbudget.com/api/mcp");
    expect(page).toContain("Claude");
    expect(page).toContain("ChatGPT");
    expect(page).toContain("Grok Bot");
    expect(page).not.toMatch(/usage is measured/i);
    expect(page).not.toMatch(/anonymous totals/i);
    expect(page).not.toMatch(/249/);
  });
});
