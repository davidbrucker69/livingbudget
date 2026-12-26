import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sitemap from "../app/sitemap";
import { GUIDES, guideUrl } from "../lib/guides";

const DIR = "apps/web/content/guides";
const text = (slug: string) => readFileSync(`${DIR}/${slug}.md`, "utf8");

describe("guides", () => {
  it("has one file for each listed guide, titled the same", () => {
    expect(readdirSync(DIR).sort()).toEqual(GUIDES.map((g) => `${g.slug}.md`).sort());
    for (const g of GUIDES) expect(text(g.slug).split("\n")[0]).toBe(`# ${g.title}`);
  });

  it("says at the top and the bottom that each is general education, not advice for the reader", () => {
    for (const g of GUIDES) {
      const lines = text(g.slug).trim().split("\n");
      for (const line of [lines[2]!, lines.at(-1)!]) {
        expect(line, g.slug).toMatch(/^> \*\*This is not legal advice\.\*\*/);
        expect(line, g.slug).toContain("This is a general guide, for education only.");
        expect(line, g.slug).toContain("isn't advice for your own situation");
      }
    }
  });

  it("puts the notice above the list on /guides", () => {
    const page = readFileSync("apps/web/app/guides/page.tsx", "utf8");
    expect(page).toContain("These guides are not legal advice.");
    expect(page.indexOf("guide-notice")).toBeLessThan(page.indexOf("guide-list"));
  });

  it("asks for I understand before the list and before every guide", () => {
    for (const p of ["page.tsx", "[slug]/page.tsx"]) expect(readFileSync(`apps/web/app/guides/${p}`, "utf8"), p).toMatch(/<LegalShell>\s*<GuideGate>[\s\S]*<\/GuideGate>\s*<\/LegalShell>/);
  });

  it("carries no draft marks, file links or dashes", () => {
    for (const g of GUIDES) expect(text(g.slug), g.slug).not.toMatch(/Legal to confirm|Draft for|\.md\)|[\u2013\u2014]/);
  });

  it("is in the sitemap", () => {
    const urls = sitemap().map((e) => e.url);
    for (const u of ["https://livingbudget.com/guides", ...GUIDES.map((g) => guideUrl(g.slug))]) expect(urls).toContain(u);
  });
});
