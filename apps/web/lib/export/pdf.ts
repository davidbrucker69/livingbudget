import type { CheckupReport } from "@livingbudget/core";
import { monthLabel } from "@livingbudget/engine";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { usd } from "../money";
import { CATEGORY_KIND, dayLabel, proposalStatus } from "./labels";

// The checkup report as a PDF: letter size, the app's colors, plain Helvetica so nothing has
// to be fetched or bundled. pdf-lib writes the file in memory; nothing touches the disk.

const INK = rgb(0x1d / 255, 0x24 / 255, 0x33 / 255);
const MUTED = rgb(0x5b / 255, 0x64 / 255, 0x75 / 255);
const LINE = rgb(0xdf / 255, 0xe3 / 255, 0xea / 255);
const ACCENT = rgb(0x1f / 255, 0x6f / 255, 0x5c / 255);
const GOOD = rgb(0x1f / 255, 0x6f / 255, 0x3c / 255);
const BAD = rgb(0xa3 / 255, 0x3a / 255, 0x2b / 255);

const W = 612;
const H = 792;
const M = 54;
const BOTTOM = 64;

/** Text the standard font can draw. Anything else (emoji, other scripts) becomes "?". */
export function drawable(font: PDFFont, s: string): string {
  const ok = new Set(font.getCharacterSet());
  let out = "";
  for (const ch of s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ")) {
    out += ok.has(ch.codePointAt(0)!) ? ch : "?";
  }
  return out;
}

/** Words into lines no wider than `width`. A word longer than a line is cut. */
export function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (let word of text.split(" ")) {
    while (font.widthOfTextAtSize(word, size) > width) {
      let n = word.length - 1;
      while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
      if (cur) lines.push(cur);
      lines.push(word.slice(0, n));
      cur = "";
      word = word.slice(n);
    }
    const next = cur ? `${cur} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > width && cur) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private doc: PDFDocument,
    public font: PDFFont,
    public bold: PDFFont,
  ) {
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pages.push(this.page);
    this.y = H - M;
  }
  need(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }
  text(s: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const x = opts.x ?? M;
    const lead = size * 1.35;
    for (const line of wrap(font, size, drawable(font, s), opts.width ?? W - M - x)) {
      this.need(lead);
      this.page.drawText(line, { x, y: this.y - size, size, font, color: opts.color ?? INK });
      this.y -= lead;
    }
    this.y -= opts.gap ?? 0;
  }
  right(s: string, xRight: number, y: number, size: number, opts: { bold?: boolean; color?: ReturnType<typeof rgb> } = {}) {
    const font = opts.bold ? this.bold : this.font;
    const t = drawable(font, s);
    this.page.drawText(t, { x: xRight - font.widthOfTextAtSize(t, size), y, size, font, color: opts.color ?? INK });
  }
  rule(color = LINE) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness: 0.75, color });
  }
  heading(s: string) {
    this.need(48);
    this.y -= 14;
    this.text(s, { size: 13, bold: true, gap: 4 });
    this.rule();
    this.y -= 8;
  }
}

const amount = (c: bigint | null) => (c === null ? "" : usd(c));

export async function checkupPdf(r: CheckupReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const title = `Checkup report: ${r.budget.name}`;
  doc.setTitle(title);
  doc.setAuthor(r.workspace.name);
  doc.setCreator("Living Budget");
  doc.setProducer("Living Budget");
  // The checkup's own time, so the same checkup always makes the same file.
  doc.setCreationDate(r.review.runAt);
  doc.setModificationDate(r.review.runAt);
  const w = new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  const per = r.per === "month" ? "a month" : "for the year";

  // Title block
  w.text("Living Budget", { size: 10, bold: true, color: ACCENT, gap: 6 });
  w.text("Checkup report", { size: 22, bold: true, gap: 2 });
  w.text(`${r.workspace.name} · ${r.budget.name}${r.budget.name.includes(String(r.budget.year)) ? "" : ` ${r.budget.year}`}`, { size: 12, color: MUTED, gap: 10 });
  const facts: [string, string][] = [
    ["Run on", dayLabel(r.review.runAt, r.workspace.timezone)],
    ["How it ran", r.review.kind === "scheduled" ? "On its schedule" : "Run by hand"],
  ];
  if (r.review.month) facts.push([r.budget.mode === "personal" ? "Month checked" : "Books read through", monthLabel(r.review.month)]);
  if (r.review.versionNo !== null) facts.push(["Plan in force", `Version ${r.review.versionNo}`]);
  for (const [k, v] of facts) {
    w.need(14);
    w.page.drawText(k, { x: M, y: w.y - 10, size: 10, font: w.font, color: MUTED });
    w.page.drawText(drawable(w.font, v), { x: M + 120, y: w.y - 10, size: 10, font: w.font, color: INK });
    w.y -= 14;
  }
  if (r.review.summary) {
    w.y -= 6;
    w.text(r.review.summary, { size: 10, color: MUTED });
  }

  // Summary: most people read only this part.
  const sm = r.summary;
  const ps = r.proposals;
  w.heading("Summary");
  if (sm.lines.length) {
    const cols = { planned: W - M - 200, actual: W - M - 100, diff: W - M };
    w.need(18 + 15 * sm.lines.length);
    let y = w.y - 9;
    w.page.drawText(drawable(w.bold, sm.plannedIsYear ? "Plan against the books" : `Planned against actual, ${sm.period}`), { x: M, y, size: 9, font: w.bold, color: MUTED });
    w.right(sm.plannedIsYear ? "Plan for the year" : "Planned", cols.planned, y, 9, { bold: true, color: MUTED });
    w.right(sm.plannedIsYear ? `Books, ${sm.period}` : "Actual", cols.actual, y, 9, { bold: true, color: MUTED });
    if (!sm.plannedIsYear) w.right("Difference", cols.diff, y, 9, { bold: true, color: MUTED });
    w.y -= 16;
    for (const [i, l] of sm.lines.entries()) {
      y = w.y - 10;
      w.page.drawText(drawable(w.font, l.label), { x: M, y, size: 10, font: w.font, color: INK });
      w.right(usd(l.plannedCents), cols.planned, y, 10);
      w.right(usd(l.actualCents), cols.actual, y, 10);
      if (!sm.plannedIsYear) {
        // Positive is better than plan: earned more, or spent less (same as the budget screen).
        const better = i === 0 ? l.actualCents - l.plannedCents : l.plannedCents - l.actualCents;
        w.right(`${better > 0n ? "+" : ""}${usd(better)}`, cols.diff, y, 10, { color: better < 0n ? BAD : GOOD });
      }
      w.y -= 15;
      w.page.drawLine({ start: { x: M, y: w.y + 3 }, end: { x: W - M, y: w.y + 3 }, thickness: 0.5, color: LINE });
    }
    w.text(sm.plannedIsYear ? "The plan is for the whole year; the books are the months read so far." : "A positive difference is better than plan: more came in, or less went out.", { size: 8, color: MUTED, gap: 6 });
    w.y -= 4;
  }
  const other = sm.suggested - sm.accepted - sm.declined - sm.open;
  w.text(
    sm.suggested === 0
      ? "This checkup suggested no changes."
      : `${sm.suggested === 1 ? "1 change" : `${sm.suggested} changes`} suggested: ${sm.accepted} accepted, ${sm.declined} declined, ${sm.open} waiting for a decision${other ? `, ${other} replaced or held back` : ""}.`,
    { size: 11, bold: true, gap: 4 },
  );
  if (sm.accepted > 0) {
    const sign = (c: bigint) => `${c > 0n ? "+" : ""}${usd(c)}`;
    const [inName, outName, netName] = r.budget.mode === "personal" ? ["income", "spending, bills and savings", "Net effect on what is left"] : ["sales", "overhead", "Net effect on profit"];
    w.text(`What you accepted moved planned ${inName} by ${sign(sm.inChangeCents)} and planned ${outName} by ${sign(sm.outChangeCents)} ${per}.`, { size: 10, gap: 4 });
    w.need(22);
    const label = `${netName}: `;
    w.page.drawText(label, { x: M, y: w.y - 13, size: 13, font: w.bold, color: INK });
    w.page.drawText(`${sign(sm.netCents)} ${per}`, { x: M + w.bold.widthOfTextAtSize(label, 13), y: w.y - 13, size: 13, font: w.bold, color: sm.netCents < 0n ? BAD : sm.netCents > 0n ? GOOD : INK });
    w.y -= 20;
  }

  w.heading("Suggested changes");
  if (ps.length === 0) w.text("This checkup found nothing to change.", { color: MUTED });

  for (const p of ps) {
    w.need(64);
    const startY = w.y;
    const statusText = proposalStatus(p.status, p.toCents !== null) + (p.decidedOn ? ` on ${p.decidedOn}` : "");
    const good = p.status === "accepted" || p.status === "edited_accepted";
    const statusW = w.bold.widthOfTextAtSize(drawable(w.bold, statusText), 9);
    w.text(p.title, { size: 11, bold: true, width: W - 2 * M - statusW - 16 });
    w.right(statusText, W - M, startY - 10, 9, { bold: true, color: good ? GOOD : p.status === "declined" ? BAD : MUTED });
    if (p.toCents !== null) {
      let line = `${amount(p.fromCents)} to ${amount(p.toCents)} ${per}`;
      if (p.editedToCents !== null) line += `. Your amount: ${amount(p.editedToCents)} ${per}`;
      w.text(line, { size: 10, gap: 2 });
    }
    w.text(`Why: ${p.ruleText}`, { size: 10, color: MUTED });
    if (p.explanation) w.text(p.explanation, { size: 10, color: MUTED });
    if (p.hold) w.text("Held for a closer look before it is offered again.", { size: 9, color: MUTED });
    w.y -= 6;
    w.rule();
    w.y -= 8;
  }

  // The plan before and after
  for (const section of r.plan) {
    w.heading(r.per === "month" ? `${section.title} ($ a month)` : section.title);
    const cols = { label: M, kind: M + 200, then: W - M - 200, now: W - M - 100, change: W - M };
    const header = () => {
      w.need(18);
      const y = w.y - 9;
      w.page.drawText("Line", { x: cols.label, y, size: 9, font: w.bold, color: MUTED });
      if (r.budget.mode === "personal") w.page.drawText("Kind", { x: cols.kind, y, size: 9, font: w.bold, color: MUTED });
      w.right("At checkup", cols.then, y, 9, { bold: true, color: MUTED });
      w.right("Now", cols.now, y, 9, { bold: true, color: MUTED });
      w.right("Change", cols.change, y, 9, { bold: true, color: MUTED });
      w.y -= 16;
    };
    if (section.rows.length === 0) {
      w.text("Nothing in this part of the plan yet.", { color: MUTED });
      continue;
    }
    header();
    let tThen = 0n;
    let tNow = 0n;
    for (const row of section.rows) {
      if (w.y - 15 < BOTTOM) {
        w.newPage();
        header();
      }
      const y = w.y - 10;
      const label = wrap(w.font, 10, drawable(w.font, row.label), (r.budget.mode === "personal" ? cols.kind : cols.then - 110) - cols.label - 8)[0] ?? "";
      w.page.drawText(label, { x: cols.label, y, size: 10, font: w.font, color: INK });
      if (r.budget.mode === "personal") w.page.drawText(drawable(w.font, CATEGORY_KIND[row.kind] ?? row.kind), { x: cols.kind, y, size: 10, font: w.font, color: MUTED });
      w.right(row.atCheckupCents === null ? "New" : usd(row.atCheckupCents), cols.then, y, 10, { color: row.atCheckupCents === null ? MUTED : INK });
      w.right(row.nowCents === null ? "Removed" : usd(row.nowCents), cols.now, y, 10, { color: row.nowCents === null ? MUTED : INK });
      const change = (row.nowCents ?? 0n) - (row.atCheckupCents ?? 0n);
      if (change !== 0n) w.right(`${change > 0n ? "+" : ""}${usd(change)}`, cols.change, y, 10, { bold: true, color: ACCENT });
      tThen += row.atCheckupCents ?? 0n;
      tNow += row.nowCents ?? 0n;
      w.y -= 15;
      w.page.drawLine({ start: { x: M, y: w.y + 3 }, end: { x: W - M, y: w.y + 3 }, thickness: 0.5, color: LINE });
    }
    if (r.budget.mode === "business") {
      w.need(16);
      const y = w.y - 10;
      w.page.drawText("Total", { x: cols.label, y, size: 10, font: w.bold, color: INK });
      w.right(usd(tThen), cols.then, y, 10, { bold: true });
      w.right(usd(tNow), cols.now, y, 10, { bold: true });
      if (tNow !== tThen) w.right(`${tNow > tThen ? "+" : ""}${usd(tNow - tThen)}`, cols.change, y, 10, { bold: true, color: ACCENT });
      w.y -= 16;
    }
  }
  w.y -= 6;
  w.text("At checkup is the plan in force when the checkup ran. Now is the plan today, after your decisions and any changes made since.", { size: 9, color: MUTED });

  // Footer on every page
  const n = w.pages.length;
  w.pages.forEach((page, i) => {
    page.drawLine({ start: { x: M, y: 44 }, end: { x: W - M, y: 44 }, thickness: 0.5, color: LINE });
    page.drawText("Living Budget · livingbudget.com", { x: M, y: 30, size: 8, font: w.font, color: MUTED });
    const label = `Page ${i + 1} of ${n}`;
    page.drawText(label, { x: W - M - w.font.widthOfTextAtSize(label, 8), y: 30, size: 8, font: w.font, color: MUTED });
  });

  return doc.save();
}
