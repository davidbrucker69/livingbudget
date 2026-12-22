import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES, LOCALE_COPY, LOCALE_PAGES, languageAlternates, localePath, localeUrl, isLocale } from "../lib/i18n";
import sitemap from "../app/sitemap";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const DASHES = /[\u2013\u2014]/;
const PENDING: Record<string, string> = { es: "Patente pendiente", fr: "Brevet en attente", de: "Patent angemeldet", pt: "Patente pendente" };

describe("locales", () => {
  it("supports es, fr, de, and pt, and rejects unknown locales", () => {
    expect([...LOCALES]).toEqual(["es", "fr", "de", "pt"]);
    expect(isLocale("zz")).toBe(false);
    expect(isLocale("en")).toBe(false);
    for (const f of ["apps/web/app/[locale]/page.tsx", "apps/web/app/[locale]/personal/page.tsx", "apps/web/app/[locale]/business/page.tsx", "apps/web/app/[locale]/answers/page.tsx"]) {
      expect(read(f)).toContain("export const dynamicParams = false");
    }
  });

  it("builds paths and hreflang alternates for every page", () => {
    expect(localePath("en", "home")).toBe("/");
    expect(localePath("es", "home")).toBe("/es");
    expect(localePath("de", "answers")).toBe("/de/answers");
    for (const page of LOCALE_PAGES) {
      const a = languageAlternates("fr", page);
      expect(a.canonical).toBe(localeUrl("fr", page));
      expect(Object.keys(a.languages).sort()).toEqual(["de", "en", "es", "fr", "pt", "x-default"]);
      expect(a.languages["x-default"]).toBe(localeUrl("en", page));
    }
  });

  it("adds reciprocal hreflang alternates on the English pages", () => {
    for (const f of ["apps/web/app/page.tsx", "apps/web/app/personal/page.tsx", "apps/web/app/business/page.tsx", "apps/web/app/answers/page.tsx"]) {
      expect(read(f), f).toMatch(/alternates: languageAlternates\("en", "(home|personal|business|answers)"\)/);
    }
  });

  it("lists all 16 localized URLs in the sitemap with language alternates", () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);
    let n = 0;
    for (const l of LOCALES)
      for (const page of LOCALE_PAGES) {
        const e = entries.find((x) => x.url === localeUrl(l, page));
        expect(e, localeUrl(l, page)).toBeTruthy();
        expect(Object.keys(e!.alternates?.languages ?? {})).toHaveLength(6);
        n++;
      }
    expect(n).toBe(16);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("links the languages from llms.txt", () => {
    const t = read("apps/web/public/llms.txt");
    expect(t).toContain("## Languages");
    for (const l of LOCALES) for (const page of LOCALE_PAGES) expect(t).toContain("(" + localeUrl(l, page) + ")");
    expect(t).not.toMatch(DASHES);
  });
});

describe("localized copy rules", () => {
  for (const l of LOCALES) {
    const c = LOCALE_COPY[l];
    const all = JSON.stringify(c);
    it(`${l}: uses the translated patent pending phrase and clean copy`, () => {
      expect(c.pending).toBe(PENDING[l]);
      expect(all).not.toMatch(DASHES);
      expect(all).not.toMatch(new RegExp("pat" + "ented|pat" + "ent protected|pat" + "ent holder|U\\\\.S\\\\. Pat" + "ent|\\\\u00AE|\\\\u2122", "i"));
      expect(all).not.toMatch(/usage is measured|anonymous totals|anonymous aggregates/i);
      expect(all).not.toMatch(/\$249|free forever|\$0\.00/i);
      expect(all).not.toMatch(/by contractors|for contractors/i);
      expect(all).toContain("Living Budget");
    });

    it(`${l}: keeps exact USD prices`, () => {
      for (const p of ["$4.99/mo", "$48.00/yr", "+$1.00/mo", "+$12.00/yr", "$29.00/mo", "$278.00/yr", "$59.00/mo", "$566.00/yr"]) expect(all, p).toContain(p);
      for (const m of all.match(/\$\d[\d,]*(\.\d+)?/g) ?? []) expect(m).toMatch(/\.\d{2}$/);
    });

    it(`${l}: has 10 FAQs on the answers page`, () => {
      expect(c.answers.faqs).toHaveLength(10);
      expect(new Set(c.answers.faqs.map((f) => f.q)).size).toBe(10);
    });

    it(`${l}: keeps Werks For You on the Business page only`, () => {
      expect(JSON.stringify({ ...c, business: undefined })).not.toMatch(/Werks/);
      const b = JSON.stringify(c.business);
      expect(b).toContain("Werks For You");
      for (const m of b.match(/Werks[^ ]*( For You)?/g) ?? []) expect(m.startsWith("Werks For You")).toBe(true);
      expect(c.business.werks).toContain(
        "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      );
    });
  }

  it("localized pages carry lang, inLanguage, JSON-LD, and one header and footer", () => {
    const shell = read("apps/web/app/[locale]/locale-shell.tsx");
    expect(shell).toContain("lang={locale}");
    expect(shell.match(/<header/g)).toHaveLength(1);
    expect(shell.match(/<footer/g)).toHaveLength(1);
    expect(read("apps/web/app/[locale]/answers/page.tsx")).toContain('"@type": "FAQPage"');
    for (const f of ["apps/web/app/[locale]/page.tsx", "apps/web/app/[locale]/personal/page.tsx", "apps/web/app/[locale]/business/page.tsx", "apps/web/app/[locale]/answers/page.tsx"]) {
      expect(read(f), f).toContain("inLanguage: locale");
    }
    expect(read("apps/web/app/[locale]/personal/page.tsx")).toContain("const business: boolean = false;");
    expect(read("apps/web/app/[locale]/page.tsx")).not.toMatch(/Werks/);
    const appShell = read("apps/web/app/components/app-shell.tsx");
    expect(appShell).toContain("(es|fr|de|pt)");
  });

  it("links Werks For You to werksforyou.com and uses >= 16px text", () => {
    const w = read("apps/web/app/components/landing/werks-link-text.tsx");
    expect(w).toContain('target="_blank"');
    const css = read("apps/web/app/landing.css");
    const block = css.slice(css.indexOf("/* Localized pages"));
    for (const m of block.match(/font-size:\s*([\d.]+)px/g) ?? []) expect(parseFloat(m.replace(/[^\d.]/g, ""))).toBeGreaterThanOrEqual(16);
  });

  it("shows the language switcher in the public footers", () => {
    for (const f of ["apps/web/app/components/landing/landing-page.tsx", "apps/web/app/answers/page.tsx", "apps/web/app/about/page.tsx", "apps/web/app/mcp/page.tsx", "apps/web/app/tools/page.tsx"])
      expect(read(f), f).toContain("<LanguageSwitcher");
  });
});
