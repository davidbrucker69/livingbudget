import ExcelJS from "exceljs";

// Spreadsheet and CSV files from plain tables. Money arrives as integer cents and is written
// as dollars only here, at the edge: CSV gets the exact text (1234.56), Excel gets a number
// in a dollar format.

export type Cell = string | number | bigint | boolean | null | { cents: bigint };

export interface Table {
  /** The sheet name in Excel (at most 31 characters). */
  name: string;
  columns: { header: string; width?: number; money?: boolean }[];
  rows: Cell[][];
  /** Optional lines above the header, such as a title. */
  title?: string;
  /** A last row in bold, such as totals. */
  totalRow?: Cell[];
}

/** Exact dollars from cents: -123456n to "-1234.56". */
export function centsText(c: bigint): string {
  const neg = c < 0n;
  const a = neg ? -c : c;
  return `${neg ? "-" : ""}${a / 100n}.${(a % 100n).toString().padStart(2, "0")}`;
}

const money = (c: bigint) => ({ cents: c });
export { money };

/**
 * Text a spreadsheet would read as a formula is written with a leading apostrophe, so a
 * payee name like "=HYPERLINK(...)" from a bank file stays text.
 */
export function safeText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function csvValue(v: Cell): string {
  if (v === null) return "";
  if (typeof v === "object") return centsText(v.cents);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "bigint" || typeof v === "number") return String(v);
  const s = safeText(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One table as CSV, with a byte order mark so Excel opens it as UTF-8. */
export function toCsv(t: Table): string {
  const lines = [t.columns.map((c) => csvValue(c.header)), ...t.rows.map((r) => r.map(csvValue))];
  if (t.totalRow) lines.push(t.totalRow.map(csvValue));
  return "\uFEFF" + lines.map((l) => l.join(",")).join("\r\n") + "\r\n";
}

const DOLLARS = '"$"#,##0.00;-"$"#,##0.00';

function excelValue(v: Cell): ExcelJS.CellValue {
  if (v === null) return null;
  if (typeof v === "object") return Number(centsText(v.cents));
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string") return safeText(v);
  return v;
}

/** Tables as sheets of one workbook. */
export async function toXlsx(tables: Table[], meta: { title: string }): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Living Budget";
  wb.title = meta.title;
  wb.created = new Date(0); // A fixed date keeps the same data giving the same file.
  const used = new Set<string>();
  for (const t of tables) {
    let name = t.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet";
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${name.slice(0, 28)} ${i}`;
    used.add(name.toLowerCase());
    const ws = wb.addWorksheet(name);
    let r = 1;
    if (t.title) {
      ws.getCell(r, 1).value = t.title;
      ws.getCell(r, 1).font = { bold: true, size: 13 };
      r += 2;
    }
    const headerRow = r;
    t.columns.forEach((c, i) => {
      const cell = ws.getCell(r, i + 1);
      cell.value = c.header;
      cell.font = { bold: true };
      cell.border = { bottom: { style: "thin" } };
      ws.getColumn(i + 1).width = c.width ?? Math.max(12, Math.min(40, c.header.length + 2));
    });
    const write = (row: Cell[], bold: boolean) => {
      r += 1;
      row.forEach((v, i) => {
        const cell = ws.getCell(r, i + 1);
        cell.value = excelValue(v);
        if (typeof v === "object" && v !== null) cell.numFmt = DOLLARS;
        if (bold) cell.font = { bold: true };
      });
    };
    for (const row of t.rows) write(row, false);
    if (t.totalRow) write(t.totalRow, true);
    ws.views = [{ state: "frozen", ySplit: headerRow }];
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** A download response. The name is kept to safe characters. */
export function download(body: Uint8Array | string, filename: string, type: string): Response {
  const safe = filename.replace(/[^\w.-]/g, "-");
  return new Response(typeof body === "string" ? body : (body as BodyInit), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${safe}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
