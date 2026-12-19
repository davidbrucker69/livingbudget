import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sitemap from "../app/sitemap";

const ABOUT = "apps/web/app/about/page.tsx";

describe("102A About page", () => {
  it("exists and credits David W. Brucker, P.E. as founder and inventor of the patent pending Living Budget", () => {
    expect(existsSync(ABOUT)).toBe(true);
    const about = readFileSync(ABOUT, "utf8");
    expect(about).toContain("David W. Brucker, P.E.");
    expect(about).toContain("founder and inventor of the patent pending Living Budget");
    expect(about).toContain("Kansas City");
    expect(about).toContain('"@type": "AboutPage"');
    expect(about).toContain('"@type": "Person"');
    expect(about).toContain('canonical: "https://livingbudget.com/about"');
  });

  it("keeps the approved track record and origin story, with two-decimal dollars", () => {
    const about = readFileSync(ABOUT, "utf8");
    for (const phrase of [
      "since 2004",
      "$36,000.00",
      "$5,000,000.00",
      "three companies",
      "about 40 staff",
      "2019 to 2025",
      "The First Freedom: A Small Book on Entrepreneurship",
      "every dollar mattered",
      "January spreadsheet",
      "Fuel, groceries, and",
      "overhead shift all year",
      "with your math and your OK",
      "included free inside Werks For You",
      "within one business day",
      "support@livingbudget.com",
    ]) {
      expect(about, phrase).toContain(phrase);
    }
  });

  it("leaves out contractor-only details, dashes, and usage wording", () => {
    const about = readFileSync(ABOUT, "utf8");
    for (const banned of [/5x10/i, /trailer/i, /35 trucks/i, /jobsite/i, /We Are Kansas/i, /usage is measured/i, /anonymous/i, /protected/i]) {
      expect(about, String(banned)).not.toMatch(banned);
    }
    expect(about).not.toMatch(/[\u2013\u2014]/);
    const werksLines = about.split("\n").filter((l) => /\bWerks\b/.test(l) && !/\bWerks For You\b/.test(l));
    expect(werksLines).toEqual([]);
  });

  it("links the homepage Who is behind it card to /about for both audiences, with Werks For You only on Business", () => {
    const trust = readFileSync("apps/web/app/components/landing/trust-strip.tsx", "utf8");
    expect(trust).toContain('href="/about"');
    expect(trust).toContain("David W. Brucker, P.E.");
    const personalBranch = trust.slice(trust.indexOf(': "Living Budget was founded'), trust.indexOf("</p>", trust.indexOf(': "Living Budget was founded')));
    expect(personalBranch).not.toContain("Werks");
  });

  it("adds About to the footers and the sitemap", () => {
    for (const file of [
      "apps/web/app/components/landing/landing-page.tsx",
      "apps/web/app/components/legal-shell.tsx",
      "apps/web/app/components/auth-shell.tsx",
      ABOUT,
    ]) {
      expect(readFileSync(file, "utf8"), file).toContain('href="/about"');
    }
    expect(sitemap().map((e) => e.url)).toContain("https://livingbudget.com/about");
  });
});
