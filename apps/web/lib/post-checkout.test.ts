import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WelcomeBanner, WELCOME_FREE_TEXT, WELCOME_SYNCING_TEXT, WELCOME_TEXT } from "../app/app/[tenant]/welcome-banner";

const WORKSPACE = "apps/web/app/app/[tenant]/page.tsx";
const BILLING_PAGE = "apps/web/app/app/[tenant]/billing/page.tsx";
const CSS = readFileSync("apps/web/app/globals.css", "utf8");

function rule(selector: string): string {
  const start = CSS.indexOf(selector + " {");
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return CSS.slice(start, CSS.indexOf("}", start));
}

describe("104A post-checkout welcome", () => {
  it("renders the approved welcome message and a dismiss link on the workspace", () => {
    const html = renderToStaticMarkup(createElement(WelcomeBanner, { tenant: "t1", plan: "personal_paid" }));
    expect(html.replaceAll("&#x27;", "'").replaceAll("&#39;", "'")).toContain(WELCOME_TEXT);
    expect(WELCOME_TEXT).toBe("Welcome to Living Budget. Your 30-day free trial is active. Let's set up your first budget.");
    expect(html).toContain('href="/app/t1"');
    expect(html).toContain("welcome-banner");
    expect(html).not.toContain(WELCOME_SYNCING_TEXT);
  });

  it("says confirmation is on its way, without blocking setup, while the Stripe webhook is still syncing", () => {
    const html = renderToStaticMarkup(createElement(WelcomeBanner, { tenant: "t1", plan: "free", checkoutStarted: true }));
    expect(html.replaceAll("&#x27;", "'").replaceAll("&#39;", "'")).toContain(WELCOME_TEXT);
    expect(html).toContain(WELCOME_SYNCING_TEXT);
  });

  it("welcomes a Free household that never went through checkout without mentioning a trial or Stripe", () => {
    const html = renderToStaticMarkup(createElement(WelcomeBanner, { tenant: "t1", plan: "free", checkoutStarted: false }));
    expect(html.replaceAll("&#x27;", "'")).toContain(WELCOME_FREE_TEXT);
    expect(html).not.toContain("trial");
    expect(html).not.toContain("Stripe");
    expect(html).not.toContain(WELCOME_SYNCING_TEXT);
  });

  it("shows the banner on ?welcome=1 for both Personal and Business workspaces", () => {
    const page = readFileSync(WORKSPACE, "utf8");
    expect(page).toContain("welcome?: string");
    expect(page.split('welcome === "1" ? <WelcomeBanner tenant={tenant} plan={data.caller.plan} checkoutStarted={data.checkoutStarted} /> : null').length - 1).toBe(2);
    // The workspace only checks sign in and membership, never billing, so a pending webhook cannot redirect it.
    expect(page).not.toContain("/billing?checkout");
    expect(page).not.toMatch(/redirect\(/);
  });

  it("styles the banner as a soft emerald rounded card with text of at least 16px", () => {
    const banner = rule(".welcome-banner");
    expect(banner).toContain("background: #fff0e2");
    expect(banner).toContain("border-radius: 14px");
    expect(banner).toContain("font-size: 16px");
  });

  it("puts a prominent Open my budget button on the billing page, beside Manage billing", () => {
    const page = readFileSync(BILLING_PAGE, "utf8");
    const actions = page.slice(page.indexOf('<div className="billing-actions">'), page.indexOf("</div>", page.indexOf('<div className="billing-actions">')));
    expect(actions).toContain('className="btn-open-budget" href={`/app/${tenant}`}');
    expect(actions).toContain("Open my budget");
    expect(actions).toContain("Manage billing");
    // Shown on every visit, including ?checkout=done: it is not wrapped in a checkout condition.
    const before = page.slice(0, page.indexOf('<div className="billing-actions">'));
    expect(before.lastIndexOf("<div className=\"card\">")).toBeGreaterThan(before.lastIndexOf("q.checkout"));
  });

  it("styles Open my budget as the forest emerald primary button, at least 44px tall", () => {
    const btn = rule("a.btn-open-budget");
    expect(btn).toContain("background: #c93426");
    expect(btn).toContain("color: #fff");
    expect(btn).toContain("border-radius: 10px");
    expect(btn).toContain("min-height: 44px");
    expect(btn).toContain("font-size: 1rem");
    expect(rule("a.btn-open-budget:hover, a.btn-open-budget:focus-visible")).toContain("background: #a92a1e");
  });

  it("uses no em or en dashes in the new copy", () => {
    for (const text of [WELCOME_TEXT, WELCOME_SYNCING_TEXT, WELCOME_FREE_TEXT, readFileSync("apps/web/app/app/[tenant]/welcome-banner.tsx", "utf8")]) {
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
