import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const LANDING = "apps/web/app/components/landing/landing-page.tsx";
const ABOUT = "apps/web/app/about/page.tsx";

function headerNav(file: string): string {
  const src = readFileSync(file, "utf8");
  const start = src.indexOf('<nav className="lp-nav" aria-label="Primary">');
  expect(start, file).toBeGreaterThan(-1);
  const end = src.indexOf("</nav>", start);
  return src.slice(start, end);
}

function labels(nav: string): string[] {
  return [...nav.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)].map((m) =>
     (m[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  );
}

describe("About in the main header navigation", () => {
  it("puts About (/about) after FAQ in the landing header used by /, /personal, and /business", () => {
    const nav = headerNav(LANDING);
    expect(nav).toMatch(/<a href="\/about" className="lp-nav-link is-desktop">\s*About\s*<\/a>/);
    const order = labels(nav).filter((l) => ["How it works", "Pricing", "FAQ", "About", "Sign in"].includes(l));
    expect(order).toEqual(["How it works", "Pricing", "FAQ", "About", "Sign in"]);
    for (const page of ["apps/web/app/page.tsx", "apps/web/app/personal/page.tsx", "apps/web/app/business/page.tsx"]) {
      expect(readFileSync(page, "utf8"), page).toContain("LandingPage");
    }
  });

  it("puts About (/about) in the /about header as the current page", () => {
    const nav = headerNav(ABOUT);
    expect(nav).toMatch(/<a href="\/about" className="lp-nav-link is-desktop[^"]*" aria-current="page">\s*About\s*<\/a>/);
    const order = labels(nav).filter((l) => ["Personal", "Business", "About", "Sign in"].includes(l));
    expect(order).toEqual(["Personal", "Business", "About", "Sign in"]);
  });

  it("keeps the About header link desktop-only so the 390px mobile header stays single-line", () => {
    const css = readFileSync("apps/web/app/landing.css", "utf8");
    const mobile = css.slice(css.indexOf("@media (max-width: 760px)"));
    expect(mobile).toMatch(/\.lp-nav-link\.is-desktop \{\s*display: none;/);
    expect(css).toMatch(/\.lp-nav-link,\s*\.lp-nav-link\.is-always \{ font-size: 16px; \}/);
  });
});
