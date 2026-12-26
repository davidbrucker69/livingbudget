import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeCheckup,
  driftLabel,
  money,
  parseMoneyInput,
  sampleInput,
  validEmail,
  validateCheckupInput,
} from "../lib/budget-checkup";
import { deliverReport, leadAlertMail, reportMail } from "../lib/budget-checkup-mail";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("budget checkup math", () => {
  it("formats currency with two decimals", () => {
    expect(money(123456)).toBe("$1,234.56");
    expect(money(0)).toBe("$0.00");
    expect(money(-41000)).toBe("-$410.00");
  });

  it("computes the Personal sample in exact cents", () => {
    const r = computeCheckup(sampleInput("personal"));
    expect(r.incomeCents).toBe(620000);
    expect(r.lockedTotalCents).toBe(269000);
    expect(r.plannedFlexibleCents).toBe(114000);
    expect(r.actualFlexibleCents).toBe(135150);
    expect(r.driftCents).toBe(21150);
    expect(r.driftStatus).toBe("over");
    expect(driftLabel(r.driftCents)).toBe("+$211.50 over plan");
    expect(r.plannedTotalCents).toBe(383000);
    expect(r.actualTotalCents).toBe(404150);
    expect(r.remainingMarginCents).toBe(215850);
    // Groceries, gas, and dining drifted; household supplies moved 6.67%, so it drifted too.
    expect(r.driftedCount).toBe(4);
    expect(r.driftedAmountCents).toBe(9250 + 3500 + 9000 + 600);
    expect(r.verdict).toBe("Your locked bills stay safe. 4 flexible categories drifted by $223.50 this month.");
  });

  it("computes the Business sample and keeps every locked line untouched", () => {
    const input = sampleInput("business");
    const r = computeCheckup(input);
    expect(r.lockedTotalCents).toBe(2459000);
    expect(r.plannedFlexibleCents).toBe(1340000);
    expect(r.actualFlexibleCents).toBe(1489000);
    expect(r.driftCents).toBe(149000);
    // Subcontractors moved 4%, within 5%, so it keeps its plan.
    const subs = r.flexible.find((l) => l.name === "Subcontractors")!;
    expect(subs.drifted).toBe(false);
    expect(subs.proposedCents).toBe(450000);
    expect(r.flexible.find((l) => l.name === "Materials")!.proposedCents).toBe(715000);
    r.locked.forEach((l, i) => expect(l.cents).toBe(input.locked[i]!.cents));
    expect(r.proposedFlexibleCents).toBe(715000 + 214000 + 450000 + 128000);
    expect(r.proposedMarginCents).toBe(4800000 - 2459000 - 1507000);
  });

  it("summarizes under plan and on plan", () => {
    const under = computeCheckup({ mode: "personal", incomeCents: 100000, locked: [], flexible: [{ name: "Food", plannedCents: 50000, actualCents: 40000 }] });
    expect(under.driftStatus).toBe("under");
    expect(driftLabel(under.driftCents)).toBe("-$100.00 under plan");
    const on = computeCheckup({ mode: "personal", incomeCents: 100000, locked: [], flexible: [{ name: "Food", plannedCents: 50000, actualCents: 51000 }] });
    expect(driftLabel(0)).toBe("On plan");
    expect(on.driftedCount).toBe(0);
    expect(on.verdict).toBe("Your locked bills stay safe. Your flexible categories stayed within 5% of plan this month.");
    const one = computeCheckup({ mode: "personal", incomeCents: 100000, locked: [], flexible: [{ name: "Food", plannedCents: 50000, actualCents: 60000 }] });
    expect(one.verdict).toBe("Your locked bills stay safe. 1 flexible category drifted by $100.00 this month.");
  });

  it("treats spending on a category planned at zero as drift", () => {
    const r = computeCheckup({ mode: "business", incomeCents: 0, locked: [], flexible: [{ name: "New", plannedCents: 0, actualCents: 2500 }] });
    expect(r.flexible[0]!.drifted).toBe(true);
    expect(r.remainingMarginCents).toBe(-2500);
    expect(r.verdict).toContain("Spending went $25.00 past your income this month.");
  });

  it("rejects negative and invalid typed amounts with plain guidance", () => {
    expect(parseMoneyInput("1,234.56")).toEqual({ ok: true, cents: 123456 });
    expect(parseMoneyInput("$12")).toEqual({ ok: true, cents: 1200 });
    expect(parseMoneyInput("-5")).toMatchObject({ ok: false });
    expect((parseMoneyInput("-5") as { error: string }).error).toMatch(/negative/);
    expect(parseMoneyInput("abc")).toMatchObject({ ok: false });
    expect(parseMoneyInput("1.234")).toMatchObject({ ok: false });
    expect(parseMoneyInput("")).toMatchObject({ ok: false });
    expect(parseMoneyInput("999999999999")).toMatchObject({ ok: false });
  });

  it("validates report figures from the API", () => {
    const s = sampleInput("personal");
    expect(validateCheckupInput({ ...s }).ok).toBe(true);
    expect(validateCheckupInput({ ...s, mode: "other" }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, incomeCents: -1 }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, incomeCents: 10.5 }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, locked: [{ name: "Rent", cents: -100 }] }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, flexible: [{ name: "Food", plannedCents: 1, actualCents: "2" }] }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, flexible: Array.from({ length: 31 }, () => ({ name: "x", plannedCents: 1, actualCents: 1 })) }).ok).toBe(false);
    expect(validateCheckupInput({ ...s, locked: undefined }).ok).toBe(false);
  });
});

describe("budget checkup email report", () => {
  it("validates emails", () => {
    expect(validEmail("pat@example.com")).toBe(true);
    expect(validEmail("not-an-email")).toBe(false);
    expect(validEmail("a@b")).toBe(false);
    expect(validEmail("a b@example.com")).toBe(false);
    expect(validEmail("a@example.com" + "x".repeat(300))).toBe(false);
    expect(validEmail(42)).toBe(false);
  });

  for (const mode of ["personal", "business"] as const) {
    it(`builds the ${mode} report with clean copy and the start button`, () => {
      const m = reportMail("pat@example.com", "Pat", sampleInput(mode));
      for (const body of [m.text, m.html!, m.subject]) {
        expect(body).not.toMatch(/[\u2014\u2013]/);
        expect(body).not.toMatch(new RegExp("pat" + "ented|\\u00AE|\\u2122"));
        expect(body).not.toMatch(/usage is measured|anonymous totals/i);
      }
      expect(m.html).toContain("font-size:16px");
      expect(m.html).not.toMatch(/font-size:1[0-5]px/);
      expect(m.html).toContain("background:#c93426");
      const url = mode === "personal" ? "https://livingbudget.com/signup?plan=free" : "https://livingbudget.com/signup?mode=business";
      expect(m.html).toContain(mode === "personal" ? "Start free" : "Start your 30-day free trial");
      expect(m.html).toContain(url);
      expect(m.text).toContain(url);
      expect(m.text).toContain(mode === "personal" ? "no card needed" : "A card is required.");
      expect(m.text).toContain("Hi Pat,");
      expect(m.text).toContain("Locked, stays the same");
      expect(m.text).toContain("Patent pending.");
      if (mode === "personal") {
        expect(m.text + m.html).not.toMatch(/Werks/);
      }
    });
  }

  it("escapes names in the report", () => {
    const input = sampleInput("personal");
    input.flexible[0]!.name = "<script>x</script>";
    const m = reportMail("pat@example.com", "<b>Pat</b>", input);
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<b>Pat");
  });

  it("builds the internal lead alert with mode and Central Time", () => {
    const input = sampleInput("business");
    const m = leadAlertMail({ email: "pat@example.com", firstName: null, mode: "business", result: computeCheckup(input), at: new Date("2026-12-22T03:11:00Z") }, "support@livingbudget.com");
    expect(m.to).toBe("support@livingbudget.com");
    expect(m.text).toContain("Mode: Business");
    expect(m.text).toContain("Dec 21, 2026, 9:11 PM CST");
    expect(m.text).not.toMatch(/[\u2014\u2013]/);
  });
});

describe("report delivery", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("saves the lead, emails the visitor, and alerts the team", async () => {
    const sent: { to: string }[] = [];
    const saveLead = vi.fn(async () => "id");
    const out = await deliverReport(
      { mailer: { live: true, send: async (m) => (sent.push(m), "sent") }, saveLead, env: { SIGNUP_NOTIFY_EMAIL: "" } },
      { email: "pat@example.com", firstName: "Pat", input: sampleInput("personal") },
    );
    expect(out).toEqual({ saved: true, emailed: "sent" });
    expect(saveLead).toHaveBeenCalledWith(expect.objectContaining({ email: "pat@example.com", mode: "personal", driftCents: 21150, lockedTotalCents: 269000 }));
    expect(sent.map((m) => m.to)).toEqual(["pat@example.com", "support@livingbudget.com"]);
  });

  it("never fails when the internal alert or the lead save throws", async () => {
    const mailer = {
      live: true,
      send: async (m: { to: string }) => {
        if (m.to !== "pat@example.com") throw new Error("alert down");
        return "sent" as const;
      },
    };
    const out = await deliverReport(
      { mailer, saveLead: async () => { throw new Error("db down"); } },
      { email: "pat@example.com", firstName: null, input: sampleInput("business") },
    );
    expect(out).toEqual({ saved: false, emailed: "sent" });
  });

  it("reports when the visitor email cannot be sent", async () => {
    const out = await deliverReport(
      { mailer: { live: true, send: async (m) => { if (m.to === "pat@example.com") throw new Error("x"); return "sent"; } }, saveLead: async () => 1 },
      { email: "pat@example.com", firstName: null, input: sampleInput("personal") },
    );
    expect(out.emailed).toBe("failed");
  });
});

describe("rate limit", () => {
  it("limits repeated requests per key", async () => {
    vi.doMock("server-only", () => ({}));
    const { overLimit } = await import("../lib/assistant");
    const key = "test-tool-" + Math.random();
    for (let i = 0; i < 3; i++) expect(overLimit(key, 3)).toBe(false);
    expect(overLimit(key, 3)).toBe(true);
  });

  it("the report route rate limits by IP and email", () => {
    const route = read("apps/web/app/api/tools/budget-checkup/report/route.ts");
    expect(route).toContain("tool-report-ip:");
    expect(route).toContain("tool-report-email:");
    expect(route).toContain("429");
  });
});

describe("tool pages copy", () => {
  const files = [
    "apps/web/app/tools/page.tsx",
    "apps/web/app/tools/budget-checkup/page.tsx",
    "apps/web/app/tools/budget-checkup/calculator.tsx",
    "apps/web/lib/budget-checkup.ts",
    "apps/web/lib/budget-checkup-mail.ts",
    "apps/web/app/api/tools/budget-checkup/report/route.ts",
  ];
  for (const f of files) {
    it(`${f} follows the copy rules`, () => {
      const t = read(f);
      expect(t).not.toMatch(/[\u2014\u2013]/);
      expect(t).not.toMatch(/usage is measured|anonymous totals|anonymous aggregates/i);
      expect(t).not.toMatch(/249/);
      expect(t).not.toMatch(new RegExp("pat" + "ented", "i"));
      expect(t).not.toMatch(/free forever/i);
    });
  }

  it("keeps Werks For You off the tool pages", () => {
    for (const f of files) expect(read(f)).not.toMatch(/Werks/);
  });

  it("lists the tool pages in the sitemap and links Free tools in the footers", () => {
    const sm = read("apps/web/app/sitemap.ts");
    expect(sm).toContain("https://livingbudget.com/tools\"");
    expect(sm).toContain("https://livingbudget.com/tools/budget-checkup");
    for (const f of ["apps/web/app/about/page.tsx", "apps/web/app/mcp/page.tsx", "apps/web/app/components/landing/landing-page.tsx"]) {
      expect(read(f)).toContain('<a href="/tools">Free tools</a>');
    }
  });

  it("has no public endpoint that lists leads", () => {
    const mig = read("packages/db/migrations/0022_tool_leads.sql");
    expect(mig).toContain("REVOKE ALL ON TABLE tool_leads FROM lb_app");
    expect(mig).not.toMatch(/GRANT SELECT[^;]*tool_leads/);
  });
});
