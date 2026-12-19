import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_PLANS, yearlySavingsLabel } from "./offer";

const PUBLIC_FILES = [
  "apps/web/app/components/landing/werks-callout.tsx",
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

  it("states the exact annual savings for each paid plan", () => {
    const labels = Object.fromEntries(PUBLIC_PLANS.map((plan) => [plan.id, yearlySavingsLabel(plan)]));
    expect(labels.personal).toBe("Save $11.88 when paying for the year");
    expect(labels.business).toBe("Save $70.00 when paying for the year");
    expect(labels["business-multi"]).toBe("Save $142.00 when paying for the year");
  });
});
