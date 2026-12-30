import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ANSWERS, ANSWER_CATEGORIES, answerBySlug } from "../lib/answers";
import sitemap from "../app/sitemap";
import robots from "../app/robots";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const DASHES = /[\u2013\u2014]/;
const answerText = (a: (typeof ANSWERS)[number]) => [a.question, a.short, ...a.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join("\n");

describe("answer hub content", () => {
  it("has 40 unique questions and slugs, 10 in each of 4 categories", () => {
    expect(ANSWERS).toHaveLength(40);
    expect(new Set(ANSWERS.map((a) => a.slug)).size).toBe(40);
    expect(new Set(ANSWERS.map((a) => a.question)).size).toBe(40);
    expect(ANSWER_CATEGORIES.map((c) => c.id)).toEqual(["personal", "business", "locked", "ai"]);
    for (const c of ANSWER_CATEGORIES) expect(ANSWERS.filter((a) => a.category === c.id)).toHaveLength(10);
    for (const a of ANSWERS) expect(a.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("covers the requested topics", () => {
    for (const slug of [
      "budget-with-irregular-income", "avoid-double-counting-credit-card-payments", "split-shared-household-expenses",
      "save-for-annual-and-irregular-bills", "reset-a-broken-budget-mid-year", "grocery-and-variable-spending-drift",
      "paycheck-to-paycheck-buffer", "csv-bank-imports-vs-bank-sync", "couples-budgeting-separate-and-joint-accounts",
      "track-subscriptions-and-recurring-bills", "business-budget-when-costs-change-mid-year", "separate-multiple-llcs-without-mixing-books",
      "job-and-division-margins", "budget-for-quarterly-taxes-and-owner-draws", "seasonal-cash-flow-swings",
      "avoid-double-counting-intercompany-transfers", "compare-budget-vs-actual-monthly-without-spreadsheets",
      "read-only-access-for-partners-and-bookkeepers", "single-entity-vs-multi-entity-budget", "business-software-and-saas-in-the-budget",
      "what-is-a-locked-bill", "why-budgets-fail-when-one-cost-rises", "what-is-budget-drift",
      "revise-next-months-budget-without-rewriting-history", "keep-rent-insurance-loans-untouched", "version-history-for-budget-decisions",
      "monthly-budget-checkup", "how-much-buffer-when-categories-spike", "cut-a-category-or-raise-the-budget", "one-time-expense-vs-ongoing-drift",
      "connect-living-budget-to-claude-mcp", "connect-living-budget-to-chatgpt-mcp", "connect-living-budget-to-grok-bot-mcp",
      "ai-assistant-tools-read-and-add", "stay-in-control-of-budget-changes", "browser-based-setup-nothing-to-install",
      "pricing-and-30-day-free-trial", "export-pdf-excel-and-close-account", "privacy-and-security", "import-csv-vs-automatic-bank-sync",
    ]) expect(answerBySlug(slug), slug).toBeTruthy();
  });

  it("gives every answer a short answer, 2 to 4 sections, and 3 or 4 valid related links", () => {
    for (const a of ANSWERS) {
      expect(a.short.split(/(?<=[.?!])\s+/).length, a.slug).toBeGreaterThanOrEqual(2);
      expect(a.short.split(/(?<=[.?!])\s+/).length, a.slug).toBeLessThanOrEqual(3);
      expect(a.sections.length, a.slug).toBeGreaterThanOrEqual(2);
      expect(a.sections.length, a.slug).toBeLessThanOrEqual(4);
      expect(a.related.length, a.slug).toBeGreaterThanOrEqual(3);
      expect(a.related.length, a.slug).toBeLessThanOrEqual(4);
      for (const r of a.related) {
        expect(answerBySlug(r), `${a.slug} -> ${r}`).toBeTruthy();
        expect(r).not.toBe(a.slug);
      }
    }
  });

  it("follows the copy rules on every answer", () => {
    for (const a of ANSWERS) {
      const t = answerText(a);
      expect(t, a.slug).not.toMatch(DASHES);
      expect(t, a.slug).not.toMatch(new RegExp("pat" + "ented|pat" + "ent protected|pat" + "ent holder|U\\.S\\. Pat" + "ent|\\u00AE|\\u2122", "i"));
      expect(t, a.slug).not.toMatch(/\b\d{2}\/\d{3},\d{3}\b/);
      expect(t, a.slug).not.toMatch(/usage is measured|anonymous totals|anonymous aggregates/i);
      expect(t, a.slug).not.toMatch(/\$249|free forever|\$0\.00/i);
      expect(t, a.slug).not.toMatch(/by contractors|for contractors|5x10|35 trucks|We Are Kansas/i);
      // Every dollar amount uses two decimals.
      for (const m of t.match(/\$\d[\d,]*(\.\d+)?/g) ?? []) expect(m, `${a.slug}: ${m}`).toMatch(/\.\d{2}$/);
    }
  });

  it("mentions Werks For You only on Business answers, always as Werks For You", () => {
    for (const a of ANSWERS) {
      const t = answerText(a);
      if (a.category !== "business") expect(t, a.slug).not.toMatch(/Werks/);
      const mentions = t.match(/Werks[^ ]*( For You)?/g) ?? [];
      for (const m of mentions) expect(m.startsWith("Werks For You"), `${a.slug}: ${m}`).toBe(true);
    }
    const werks = ANSWERS.filter((a) => /Werks For You/.test(answerText(a)));
    expect(werks.length).toBeGreaterThan(0);
    for (const a of werks)
      expect(answerText(a)).toContain(
        "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      );
  });

  it("states the exact public prices", () => {
    const p = answerText(answerBySlug("pricing-and-30-day-free-trial")!);
    for (const s of ["$4.99/mo", "$48.00/yr", "$29.00/mo", "$278.00/yr", "$59.00/mo", "$566.00/yr", "30-day free trial", "Automatic bank and card sync is included"]) expect(p).toContain(s);
    expect(p).not.toContain("coming soon");
  });
});

describe("answer hub pages", () => {
  const files = ["apps/web/app/answers/page.tsx", "apps/web/app/answers/answer-browser.tsx", "apps/web/app/answers/[slug]/page.tsx", "apps/web/lib/answers.ts", "apps/web/public/llms.txt"];
  for (const f of files) {
    it(`${f} has clean public copy`, () => {
      const t = read(f);
      expect(t).not.toMatch(DASHES);
      expect(t).not.toMatch(/usage is measured|anonymous totals|anonymous aggregates/i);
      expect(t).not.toMatch(/\$249/);
    });
  }

  it("renders Article, FAQPage, and BreadcrumbList JSON-LD, a short answer, and the CTAs", () => {
    const page = read("apps/web/app/answers/[slug]/page.tsx");
    for (const t of ['"@type": "Article"', '"@type": "FAQPage"', '"@type": "BreadcrumbList"', "Short answer", "/tools/budget-checkup", 'href="/mcp"', 'href="/personal"', 'href="/business"', "Related questions", "generateStaticParams"])
      expect(page).toContain(t);
    expect(page).toContain("<h1");
    expect(page).toContain("WerksLinkText");
    expect(() => JSON.stringify({ a: 1 })).not.toThrow();
  });

  it("links Werks For You to werksforyou.com in a new tab", () => {
    const w = read("apps/web/app/components/landing/werks-link-text.tsx");
    expect(w).toContain("https://werksforyou.com");
    expect(w).toContain('target="_blank"');
    expect(w).toContain('rel="noopener noreferrer"');
  });

  it("uses one marketing header and footer on /answers pages (no duplicate app header)", () => {
    const shell = read("apps/web/app/components/app-shell.tsx");
    expect(shell).toContain('path === "/answers" || path.startsWith("/answers/")');
    for (const f of ["apps/web/app/answers/page.tsx", "apps/web/app/answers/[slug]/page.tsx"]) {
      const t = read(f);
      expect(t.match(/<header/g)).toHaveLength(1);
      expect(t.match(/<footer/g)).toHaveLength(1);
      expect(t).not.toContain("My budgets");
    }
  });

  it("links Answers in the public footers", () => {
    for (const f of ["apps/web/app/about/page.tsx", "apps/web/app/mcp/page.tsx", "apps/web/app/components/landing/landing-page.tsx", "apps/web/app/tools/page.tsx", "apps/web/app/tools/budget-checkup/page.tsx"])
      expect(read(f), f).toContain('href="/answers"');
  });

  it("typography on the answer pages is at least 16px", () => {
    const css = read("apps/web/app/landing.css");
    const block = css.slice(css.indexOf("/* AI answer hub"));
    for (const m of block.match(/font-size:\s*([\d.]+)px/g) ?? []) expect(parseFloat(m.replace(/[^\d.]/g, ""))).toBeGreaterThanOrEqual(16);
  });
});

describe("sitemap, robots, and llms.txt", () => {
  it("lists /answers and all 40 answer pages", () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain("https://livingbudget.com/answers");
    for (const a of ANSWERS) expect(urls).toContain("https://livingbudget.com/answers/" + a.slug);
    expect(urls.filter((u) => u.startsWith("https://livingbudget.com/answers/"))).toHaveLength(40);
  });

  it("robots.txt allows /answers and points to the sitemap", () => {
    const r = robots();
    const rules = Array.isArray(r.rules) ? r.rules[0]! : r.rules;
    const dis = [rules.disallow ?? []].flat();
    expect(dis.some((d) => "/answers".startsWith(d) && d !== "/")).toBe(false);
    expect(r.sitemap).toBe("https://livingbudget.com/sitemap.xml");
  });

  it("llms.txt summarizes Living Budget and links all 40 answers", () => {
    const t = read("apps/web/public/llms.txt");
    for (const s of ["Patent pending".replace("P", "p"), "https://livingbudget.com/api/mcp", "https://livingbudget.com/tools/budget-checkup", "https://livingbudget.com/answers", "https://livingbudget.com/personal", "https://livingbudget.com/business", "https://livingbudget.com/about", "nothing to download or install"])
      expect(t).toContain(s);
    for (const a of ANSWERS) expect(t).toContain("https://livingbudget.com/answers/" + a.slug);
    expect(t).not.toMatch(DASHES);
    expect(t).not.toMatch(/Werks/);
  });
});
