import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { decisionTotals, type CheckupReport, type ExportProposal, type PersonalBudgetExport } from "@livingbudget/core";
import { fileSlug, proposalStatus } from "./labels";
import { checkupPdf } from "./pdf";
import { centsText, money, safeText, toCsv, toXlsx, type Table } from "./sheet";
import { personalActualTable, personalBudgetTable } from "./tables";

const table: Table = {
  name: "Test",
  columns: [{ header: "Payee" }, { header: "Amount", money: true }, { header: "Transfer" }],
  rows: [
    ["Corner Store", money(-1234n), false],
    ['Says "hi", twice', money(500000n), true],
    ["=HYPERLINK(\"x\")", money(-5n), false],
  ],
};

describe("money at the edge", () => {
  it("writes cents as exact dollars", () => {
    expect(centsText(0n)).toBe("0.00");
    expect(centsText(-5n)).toBe("-0.05");
    expect(centsText(123456789n)).toBe("1234567.89");
  });

  it("keeps text a spreadsheet would run as a formula as text", () => {
    expect(safeText("=1+1")).toBe("'=1+1");
    expect(safeText("@cmd")).toBe("'@cmd");
    expect(safeText("Kroger")).toBe("Kroger");
  });
});

describe("CSV", () => {
  it("quotes, escapes and marks UTF-8", () => {
    const csv = toCsv(table);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual(["Payee,Amount,Transfer", "Corner Store,-12.34,No", '"Says ""hi"", twice",5000.00,Yes', `"'=HYPERLINK(""x"")",-0.05,No`, ""]);
  });
});

describe("Excel", () => {
  it("writes numbers in a dollar format, one sheet per table, with unique names", async () => {
    const bytes = await toXlsx([table, { ...table, title: "Second" }], { title: "Test" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.buffer as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Test", "Test 2"]);
    const ws = wb.worksheets[0]!;
    expect(ws.getCell("A1").value).toBe("Payee");
    expect(ws.getCell("B2").value).toBe(-12.34);
    expect(ws.getCell("B2").numFmt).toContain("$");
    expect(ws.getCell("A4").value).toBe("'=HYPERLINK(\"x\")");
    expect(wb.worksheets[1]!.getCell("A3").value).toBe("Payee");
  });
});

describe("budget tables", () => {
  const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  const d: PersonalBudgetExport = {
    budget: { id: "b", mode: "personal", budgetYear: 2026, fiscalYearStartMonth: 1, status: "active", name: "Home 2026" },
    months,
    categories: [
      { name: "Salary", kind: "income", planned: months.map(() => 500000n), actual: months.map((_, i) => (i === 0 ? 510000n : 0n)) },
      { name: "Groceries", kind: "variable", planned: months.map(() => 80000n), actual: months.map((_, i) => (i === 0 ? 93000n : 0n)) },
    ],
    checkups: [],
  };
  it("sums the year and signs the difference so positive is better than plan", () => {
    const b = personalBudgetTable(d);
    expect(b.rows[0]!.at(-1)).toEqual(money(6000000n));
    const a = personalActualTable(d);
    expect(a.rows.slice(0, 2)).toEqual([
      ["2026-01", "Salary", "Income", money(500000n), money(510000n), money(10000n)],
      ["2026-01", "Groceries", "Spending", money(80000n), money(93000n), money(-13000n)],
    ]);
  });
});

describe("labels", () => {
  it("names outcomes in plain words", () => {
    expect(proposalStatus("edited_accepted", true)).toBe("Accepted with your own amount");
    expect(proposalStatus("declined", false)).toBe("Dismissed");
    expect(fileSlug("Home Budget 2026 / Café")).toBe("Home-Budget-2026-Cafe");
  });
});

const withSummary = (r: Omit<CheckupReport, "summary">): CheckupReport => ({
  ...r,
  summary: {
    period: "Sep to Nov 2026",
    lines: [
      { label: "Income", plannedCents: 1500000n, actualCents: 1530000n },
      { label: "Spending, bills and savings", plannedCents: 690000n, actualCents: 720000n },
    ],
    plannedIsYear: false,
    ...decisionTotals(r.proposals),
  },
});

describe("decision totals", () => {
  const p = (kind: string, status: string, from: bigint | null, to: bigint | null, edited: bigint | null = null): ExportProposal => ({
    title: "t", ruleText: "r", explanation: null, kind, status, fromCents: from, toCents: to, editedToCents: edited, decidedOn: null, hold: false,
  });
  it("nets accepted changes: money in less money out, with the person's own amount when given", () => {
    const t = decisionTotals([
      p("cat", "edited_accepted", 80000n, 93000n, 90000n),
      p("new", "accepted", 0n, 4500n),
      p("income", "accepted", 500000n, 520000n),
      p("cat", "declined", 30000n, 24000n),
      p("notice", "accepted", null, null),
      p("cat", "open", 1n, 2n),
      p("cat", "suppressed", 1n, 2n),
    ]);
    expect(t).toEqual({ suggested: 7, accepted: 4, declined: 1, open: 1, inChangeCents: 20000n, outChangeCents: 14500n, netCents: 5500n });
  });
});

describe("checkup PDF", () => {
  const report = (n: number): CheckupReport => withSummary({
    workspace: { name: "Made Up Household", mode: "personal", timezone: "America/Chicago" },
    budget: { name: "Home 2026", year: 2026, mode: "personal" },
    review: { id: "r", runAt: new Date("2026-12-10T15:00:00Z"), kind: "manual", month: "2026-12", summary: null, versionNo: 2 },
    per: "month",
    plan: [{ title: "Plan for Dec 2026", rows: Array.from({ length: n }, (_, i) => ({ label: `Category ${i} 🍕`, kind: "variable", atCheckupCents: 1000n * BigInt(i), nowCents: i % 3 ? 1000n * BigInt(i) : null })) }],
    proposals: [
      { title: "Raise Groceries", ruleText: "Groceries averaged $930 a month over the last 3 months against a plan of $800. ".repeat(4), explanation: null, kind: "cat", status: "edited_accepted", fromCents: 84000n, toCents: 93000n, editedToCents: 90000n, decidedOn: "2026-12-11", hold: false },
      { title: "A notice", ruleText: "Averyveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryveryverylongword", explanation: "日本語", kind: "notice", status: "open", fromCents: null, toCents: null, editedToCents: null, decidedOn: null, hold: true },
    ],
  });

  it("makes a valid PDF that flows onto more pages and draws text the font lacks as ?", async () => {
    const one = await PDFDocument.load(await checkupPdf(report(5)));
    expect(one.getPageCount()).toBe(1);
    expect(one.getTitle()).toBe("Checkup report: Home 2026");
    const many = await PDFDocument.load(await checkupPdf(report(120)));
    expect(many.getPageCount()).toBeGreaterThan(2);
  });

  it("gives the same bytes for the same checkup", async () => {
    expect(Buffer.from(await checkupPdf(report(3))).equals(Buffer.from(await checkupPdf(report(3))))).toBe(true);
  });
});
