import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import sitemap from "../app/sitemap";

const read = (rel: string) => readFileSync(resolve(import.meta.dirname, "..", rel), "utf8");

describe("New Year page", () => {
  const page = read("app/new-year/page.tsx");
  const og = read("app/new-year/opengraph-image.tsx");

  it("follows the public copy rules", () => {
    for (const t of [page, og]) {
      expect(t).not.toMatch(/[\u2013\u2014]/);
      expect(t).not.toMatch(/Werks|\$249/i);
      for (const m of t.match(/\$\d[\d,]*(\.\d+)?/g) ?? []) expect(m).toMatch(/\.\d{2}$/);
    }
  });

  it("says bank sync is available, starting is free with no card, and the trial needs one", () => {
    expect(page).toContain("Automatic bank and card sync is available too.");
    expect(page).not.toContain("coming soon");
    expect(page).toContain("with no card needed");
    expect(page).toContain("free trial, which needs a card");
    expect(page).toContain("FREE_NOTE");
  });

  it("leads with the free Budget Checkup", () => {
    expect(page).toContain('"/tools/budget-checkup"');
    expect(page.indexOf("Run the free Budget Checkup")).toBeLessThan(page.indexOf("lp-btn-cream"));
  });

  it("is in the sitemap and llms.txt, and brings its own header", () => {
    expect(sitemap().map((e) => e.url)).toContain("https://livingbudget.com/new-year");
    expect(read("public/llms.txt")).toContain("https://livingbudget.com/new-year");
    expect(read("app/components/app-shell.tsx")).toContain('"/new-year"');
  });
});
