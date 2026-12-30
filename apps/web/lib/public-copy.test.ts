import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_PLANS, yearlySavingsLabel } from "./offer";

const PUBLIC_FILES = [
  "apps/web/app/components/landing/werks-callout.tsx",
  "apps/web/app/components/landing/trust-strip.tsx",
  "apps/web/app/components/landing/landing-page.tsx",
  "apps/web/app/components/landing/pricing-section.tsx",
  "apps/web/app/business/page.tsx",
  "apps/web/app/personal/page.tsx",
  "apps/web/app/page.tsx",
  "apps/web/lib/videos.ts",
  "apps/web/lib/offer.ts",
];

function standaloneWerks(text: string): string[] {
  return text
    .split("\n")
    .filter((line) => /\bWerks\b/.test(line) && !/\bWerks For You\b/.test(line) && !/werksforyou\.com/.test(line));
}

describe("public Business copy", () => {
  it("uses Werks For You and never a standalone Werks name", () => {
    const callout = readFileSync("apps/web/app/components/landing/werks-callout.tsx", "utf8");
    expect(callout).toContain("Included free with Werks For You");
    expect(callout).toContain(
      "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
    );
    expect(callout).toContain("Open Werks For You");
    expect(callout).toContain("https://werksforyou.com");

    for (const file of PUBLIC_FILES) {
      const text = readFileSync(file, "utf8");
      expect(standaloneWerks(text), file).toEqual([]);
    }

    const personal = readFileSync("apps/web/app/personal/page.tsx", "utf8");
    expect(personal).not.toMatch(/Werks/);
  });

  it("keeps the approved Privacy and Terms wording for ZIP codes and anonymized benchmarks", () => {
    const privacy = readFileSync("apps/web/app/privacy/page.tsx", "utf8");
    const terms = readFileSync("apps/web/app/terms/page.tsx", "utf8");
    expect(privacy).toContain("Your email address, your ZIP or postal code, your name if you give it, and your");
    const signup = readFileSync("apps/web/app/signup/page.tsx", "utf8") + readFileSync("apps/web/app/signup/signup-form.tsx", "utf8");
    expect(signup).toContain('name="postalCode"');
    expect(signup).toContain("required");
    expect(signup).not.toContain("Used only for anonymous regional spending totals.");
    expect(signup).not.toContain("Optional. Used only for anonymous regional spending totals.");
    expect(privacy).toContain("Anonymous aggregate totals and benchmarks");
    expect(privacy).toContain("We may use, publish, share, license, or sell these");
    expect(privacy).toContain("The anonymized,");
    expect(privacy).toContain("aggregated benchmarks and reports described above do not contain personal data");
    expect(terms).toContain("to create anonymized, aggregated totals, benchmarks, indexes, and");
    expect(terms).toContain("Anonymized benchmarks and reports");
    expect(terms).toContain("Living Budget owns any anonymized, aggregated totals, benchmarks, indexes, and reports it");
    expect(privacy).not.toMatch(/[\u2013\u2014]/);
    expect(terms).not.toMatch(/[\u2013\u2014]/);
  });

  it("discloses the approved linked bank, sharing, and disconnect wording", () => {
    const privacy = readFileSync("apps/web/app/privacy/page.tsx", "utf8")
      .replace(/&apos;/g, "'")
      .replace(/<a[^>]*>|<\/a>/g, "")
      .replace(/\{" "\}/g, " ")
      .replace(/\s+/g, " ")
      .replace(/ \./g, ".");
    for (const text of [
      "We do not use data from linked banks or cards in our anonymous aggregate totals or benchmarks. We do not use them for advertising, and we do not sell them.",
      "If your paid plan ends, we pause syncing but keep the bank connection and the transactions already brought in until you disconnect the bank, close the budget, or delete your account. You can still disconnect the bank after your paid plan ends.",
      "Plaid also uses the data it collects for its own purposes, including improving its services and developing new products, as described in its End User Privacy Policy.",
      "If you share a budget with other people, they can see its data, including linked bank and card data, according to the access they have. If you choose to connect an AI assistant, it can receive the data for the budget and access you approve, including linked bank and card data. You can revoke an assistant's access at any time. The anonymized,",
    ]) expect(privacy).toContain(text);
  });

  it("states the exact annual savings for each paid plan", () => {
    const labels = Object.fromEntries(PUBLIC_PLANS.map((plan) => [plan.id, yearlySavingsLabel(plan)]));
    expect(labels.personal).toBe("Save $11.88 when paying for the year");
    expect(labels.business).toBe("Save $70.00 when paying for the year");
    expect(labels["business-multi"]).toBe("Save $142.00 when paying for the year");
  });

  it("keeps usage measurement and anonymous totals mentions out of everything except Privacy, Terms, and the Account settings toggle", () => {
    const files = [
      ...PUBLIC_FILES,
      "apps/web/app/signup/page.tsx",
      "apps/web/app/app/page.tsx",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/usage is measured/i);
      expect(text, file).not.toMatch(/anonymous/i);
    }
    const settings = readFileSync("apps/web/app/app/[tenant]/settings/page.tsx", "utf8");
    expect(settings).not.toContain("Used only for anonymous regional spending totals.");
  });

  it("applies the 100A copy fixes without dashes or Personal Werks mentions", () => {
    const personal = PUBLIC_PLANS.find((plan) => plan.id === "personal")!;
    expect(personal.subline).toBe("");
    expect(personal.bullets.filter((b) => b.startsWith("Automatic bank and card sync")).length).toBe(1);
    const timeline = readFileSync("apps/web/app/components/landing/version-timeline-preview.tsx", "utf8");
    expect(timeline).not.toContain("bank imports");
    expect(timeline).toContain("12 months of uploaded bank CSV or Excel history");
    const landing = readFileSync("apps/web/app/components/landing/landing-page.tsx", "utf8");
    expect(landing).not.toContain("Estimates are coming soon");
    const trust = readFileSync("apps/web/app/components/landing/trust-strip.tsx", "utf8");
    expect(trust).toContain("support@livingbudget.com");
    for (const file of [...PUBLIC_FILES, "apps/web/app/signup/signup-form.tsx"]) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
