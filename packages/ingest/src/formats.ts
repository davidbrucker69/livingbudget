import Papa from "papaparse";
import ExcelJS from "exceljs";
import { parseAmount } from "./amounts.js";
import { parseDate, type DateOrder } from "./dates.js";
import type { ImportedLine, Rejected } from "./normalize.js";

export type FileFormat = "csv" | "tsv" | "xlsx" | "ofx" | "qfx" | "qif";

/** The format from the file name and its first bytes. Legacy .xls is not read (save as .xlsx or CSV). */
export function detectFormat(fileName: string, head: string): FileFormat | null {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "ofx" || ext === "qfx" || /<OFX>|OFXHEADER/i.test(head)) return ext === "qfx" ? "qfx" : "ofx";
  if (ext === "qif" || /^!Type:/im.test(head)) return "qif";
  if (ext === "xlsx" || head.startsWith("PK")) return "xlsx";
  if (ext === "tsv" || (ext === "txt" && head.includes("\t"))) return "tsv";
  if (ext === "csv" || ext === "txt") return "csv";
  return null;
}

/** A delimited text file as rows of cells. */
export function readDelimited(text: string, delimiter?: "," | "\t" | ";"): string[][] {
  const r = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { delimiter: delimiter ?? "", skipEmptyLines: "greedy" });
  return r.data.map((row) => row.map((c) => String(c ?? "")));
}

/** The first worksheet of an .xlsx as rows of cells (dates as YYYY-MM-DD). */
export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let i = 1; i <= ws.columnCount; i++) {
      const v = row.getCell(i).value;
      if (v instanceof Date) cells.push(v.toISOString().slice(0, 10));
      else if (v && typeof v === "object" && "result" in v) cells.push(String((v as { result: unknown }).result ?? ""));
      else if (v && typeof v === "object" && "text" in v) cells.push(String((v as { text: unknown }).text ?? ""));
      else cells.push(v === null || v === undefined ? "" : String(v));
    }
    out.push(cells);
  });
  return out;
}

const tag = (block: string, name: string): string | null => {
  const m = new RegExp(`<${name}>([^<\\r\\n]*)`, "i").exec(block);
  return m ? m[1]!.trim() : null;
};

/** OFX and QFX (SGML 1.x or XML 2.x): every STMTTRN as an imported line. */
export function readOfx(text: string): { lines: ImportedLine[]; rejected: Rejected[]; accountId: string | null } {
  const lines: ImportedLine[] = [];
  const rejected: Rejected[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]!);
  blocks.forEach((b, i) => {
    const date = parseDate(tag(b, "DTPOSTED") ?? "");
    const cents = parseAmount(tag(b, "TRNAMT") ?? "", ".");
    if (!date || cents === null) return rejected.push({ line: i + 1, reason: "Transaction without a date or amount." });
    lines.push({
      line: i + 1,
      postedDate: date,
      amountCents: cents,
      payee: tag(b, "NAME") ?? tag(b, "PAYEE") ?? "",
      memo: tag(b, "MEMO"),
      category: null,
      account: null,
      pending: false,
      sourceRef: tag(b, "FITID"),
    });
  });
  return { lines, rejected, accountId: tag(text, "ACCTID") };
}

/** QIF: one record per "^", D date, T or U amount, P payee, M memo, L category. */
export function readQif(text: string, order: DateOrder = "MDY"): { lines: ImportedLine[]; rejected: Rejected[] } {
  const lines: ImportedLine[] = [];
  const rejected: Rejected[] = [];
  const records = text.replace(/\r/g, "").split(/^\^\s*$/m);
  let n = 0;
  for (const rec of records) {
    const fields = new Map<string, string>();
    for (const l of rec.split("\n")) {
      if (!l || l.startsWith("!")) continue;
      if (!fields.has(l[0]!)) fields.set(l[0]!, l.slice(1).trim());
    }
    if (!fields.size) continue;
    n += 1;
    const date = parseDate((fields.get("D") ?? "").replace("'", "/"), order);
    const cents = parseAmount(fields.get("T") ?? fields.get("U") ?? "", ".");
    if (!date || cents === null) {
      rejected.push({ line: n, reason: "Record without a date or amount." });
      continue;
    }
    lines.push({ line: n, postedDate: date, amountCents: cents, payee: fields.get("P") ?? "", memo: fields.get("M") ?? null, category: fields.get("L") ?? null, account: null, pending: false, sourceRef: fields.get("N") ?? null });
  }
  return { lines, rejected };
}
