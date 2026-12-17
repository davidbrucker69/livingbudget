import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  applyMap, categorize, detectFormat, detectHeaderRow, detectTransfers, fingerprints, layoutSignature,
  normalizePayee, parseAmount, parseDate, proposeMap, readDelimited, readOfx, readQif, readXlsx,
} from "../src/index.js";

// Made up statements only.

describe("parseAmount", () => {
  it.each([
    ["$1,234.56", 123456n], ["1.234,56", 123456n], ["(12.34)", -1234n], ["12.34-", -1234n],
    ["-$5", -500n], ["$ 930", 93000n], ["USD 40", 4000n], ["1,234", 123400n], ["0,99", 99n],
    ["12", 1200n], ["€1.234.567,8", 123456780n], ["", null], ["abc", null], ["1.234.5", null],
  ])("%s", (raw, want) => expect(parseAmount(raw)).toBe(want));
});

describe("parseDate", () => {
  it("reads the common export forms", () => {
    expect(parseDate("2027-03-01")).toBe("2027-03-01");
    expect(parseDate("3/1/27")).toBe("2027-03-01");
    expect(parseDate("01.03.2027", "DMY")).toBe("2027-03-01");
    expect(parseDate("20270301120000[-5:EST]")).toBe("2027-03-01");
    expect(parseDate("Mar 1, 2027")).toBe("2027-03-01");
    expect(parseDate("2/30/2027")).toBeNull();
  });
});

const CSV = `Made Up Bank statement
Account ending 1234

Date,Description,Amount,Category
03/01/2027,KROGER #123,-82.15,Groceries
03/01/2027,KROGER #123,-82.15,Groceries
03/02/2027,PAYCHECK MADE UP CO,"2,850.00",Income
03/03/2027,TRANSFER TO SAVINGS,-500.00,
bad,row,1,
`;

describe("CSV import", () => {
  it("finds the header, proposes a map, normalizes and rejects with reasons", () => {
    const rows = readDelimited(CSV);
    const h = detectHeaderRow(rows);
    expect(h).toBe(2);
    const map = proposeMap(rows[h]!, rows.slice(h + 1))!;
    expect(map).toMatchObject({ date: 0, payee: 1, amount: 2, category: 3 });
    const { lines, rejected } = applyMap(rows.slice(h + 1), map, h + 2);
    expect(lines.map((l) => l.amountCents)).toEqual([-8215n, -8215n, 285000n, -50000n]);
    expect(rejected).toEqual([{ line: 8, reason: "No date this import can read." }]);
    expect(layoutSignature(rows[h]!)).toBe(layoutSignature([" date", "DESCRIPTION ", "amount", "Category"]));
  });

  it("reads debit and credit columns", () => {
    const rows = readDelimited("Date,Description,Debit,Credit\n2027-03-01,Coffee,4.50,\n2027-03-02,Refund,,10.00\n");
    const map = proposeMap(rows[0]!, rows.slice(1))!;
    expect(applyMap(rows.slice(1), map).lines.map((l) => l.amountCents)).toEqual([-450n, 1000n]);
  });

  it("gives identical same-day purchases distinct fingerprints and repeats them on re-import", () => {
    const rows = readDelimited(CSV);
    const map = proposeMap(rows[2]!, rows.slice(3))!;
    const lines = applyMap(rows.slice(3), map).lines.map((l) => ({ ...l, accountKey: "acct-1" }));
    const a = fingerprints(lines);
    expect(new Set(a).size).toBe(4);
    expect(fingerprints(lines)).toEqual(a);
    expect(normalizePayee("KROGER #123")).toBe("kroger");
  });
});

describe("OFX and QIF", () => {
  it("reads OFX transactions", () => {
    const ofx = `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>9999</BANKACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270305<TRNAMT>-45.10<FITID>A1<NAME>MADE UP FUEL</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20270306120000<TRNAMT>100.00<FITID>A2<NAME>REFUND</STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    expect(detectFormat("x.qfx", ofx)).toBe("qfx");
    const r = readOfx(ofx);
    expect(r.accountId).toBe("9999");
    expect(r.lines.map((l) => [l.postedDate, l.amountCents, l.payee, l.sourceRef])).toEqual([
      ["2027-03-05", -4510n, "MADE UP FUEL", "A1"],
      ["2027-03-06", 10000n, "REFUND", "A2"],
    ]);
  });

  it("reads QIF records", () => {
    const qif = "!Type:Bank\nD03/01'27\nT-1,850.00\nPMade Up Landlord\nLRent\n^\nD03/02/2027\nT25.00\nPInterest\n^\n";
    expect(readQif(qif).lines.map((l) => [l.postedDate, l.amountCents, l.category])).toEqual([
      ["2027-03-01", -185000n, "Rent"],
      ["2027-03-02", 2500n, null],
    ]);
  });

  it("reads the first sheet of an xlsx", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Sheet1");
    ws.addRow(["Date", "Description", "Amount"]);
    ws.addRow([new Date(Date.UTC(2027, 2, 1)), "Made up store", -12.5]);
    const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const rows = await readXlsx(bytes);
    expect(rows).toEqual([["Date", "Description", "Amount"], ["2027-03-01", "Made up store", "-12.5"]]);
    const map = proposeMap(rows[0]!, rows.slice(1))!;
    expect(applyMap(rows.slice(1), map).lines[0]!.amountCents).toBe(-1250n);
  });
});

describe("transfers and categories", () => {
  it("pairs an outflow and inflow of the same amount across accounts within 3 days", () => {
    const ids = detectTransfers([
      { id: "a", accountId: "chk", postedDate: "2027-03-03", amountCents: -50000n },
      { id: "b", accountId: "sav", postedDate: "2027-03-04", amountCents: 50000n },
      { id: "c", accountId: "chk", postedDate: "2027-03-03", amountCents: -50000n },
      { id: "d", accountId: "sav", postedDate: "2027-03-10", amountCents: 50000n },
    ]);
    expect([...ids].sort()).toEqual(["a", "b"]);
  });

  it("uses the user's rules, then the file category, then the merchant table", () => {
    const cats = [{ id: "g", name: "Groceries" }, { id: "d", name: "Dining" }, { id: "x", name: "Household" }];
    const line = { payee: "KROGER #123", amountCents: -8215n, accountId: "chk", fileCategory: null };
    expect(categorize(line, [], cats)).toEqual({ categoryId: "g", via: "merchant" });
    expect(categorize({ ...line, fileCategory: "household" }, [], cats)).toEqual({ categoryId: "x", via: "file" });
    const rule = { categoryId: "d", payeeContains: "kroger", amountMinCents: null, amountMaxCents: null, accountId: null };
    expect(categorize({ ...line, fileCategory: "household" }, [rule], cats)).toEqual({ categoryId: "d", via: "rule" });
  });
});
