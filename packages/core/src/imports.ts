import type { Tx } from "@livingbudget/db";
import {
  applyMap,
  categorize,
  detectFormat,
  detectHeaderRow,
  detectTransfers,
  fingerprints,
  layoutSignature,
  normalizePayee,
  proposeMap,
  readDelimited,
  readOfx,
  readQif,
  readXlsx,
  type ColumnMap,
  type FileFormat,
  type ImportedLine,
  type Rejected,
} from "@livingbudget/ingest";
import { canAddTransactions, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { badInput, forbidden, notFound } from "./errors.js";

export type FilePreview =
  | { kind: "table"; format: FileFormat; headers: string[]; rows: string[][]; firstLine: number; signature: string; proposedMap: ColumnMap | null }
  | { kind: "lines"; format: FileFormat; lines: ImportedLine[]; rejected: Rejected[] };

const MAX_BYTES = 10 * 1024 * 1024;

/** Read a file into a preview. Nothing is saved until the person confirms the import. */
export async function previewFile(fileName: string, bytes: Uint8Array): Promise<FilePreview> {
  if (bytes.byteLength > MAX_BYTES) throw badInput("Files up to 10 MB can be imported.");
  const text = new TextDecoder("utf-8").decode(bytes);
  const format = detectFormat(fileName, text.slice(0, 2048));
  if (!format) throw badInput("This file type cannot be imported. Use CSV, Excel (.xlsx), OFX, QFX or QIF.");
  if (format === "ofx" || format === "qfx") {
    const r = readOfx(text);
    return { kind: "lines", format, lines: r.lines, rejected: r.rejected };
  }
  if (format === "qif") {
    const r = readQif(text);
    return { kind: "lines", format, lines: r.lines, rejected: r.rejected };
  }
  const table = format === "xlsx" ? await readXlsx(bytes) : readDelimited(text, format === "tsv" ? "\t" : undefined);
  const h = detectHeaderRow(table);
  const headers = (table[h] ?? []).map((x) => String(x ?? "").trim());
  const rows = table.slice(h + 1).map((r) => r.map((x) => String(x ?? "")));
  return { kind: "table", format, headers, rows, firstLine: h + 2, signature: layoutSignature(headers), proposedMap: proposeMap(headers, rows.slice(0, 20)) };
}

/** A saved column map for a layout, so the next file with that layout imports in one step. */
export async function savedMap(tx: Tx, signature: string): Promise<ColumnMap | null> {
  const [m] = await tx`SELECT mapping FROM column_maps WHERE layout_signature = ${signature}`;
  return (m?.mapping as ColumnMap | undefined) ?? null;
}

export interface ConfirmImport {
  accountId: string;
  fileName: string;
  preview: FilePreview;
  /** Required for a table; the person's confirmed map. */
  map?: ColumnMap;
}

/**
 * Confirm an import: lines are categorized (rules, then the file's category, then the
 * merchant table), de-duplicated by fingerprint, and transfers between the person's own
 * accounts are flagged so they never count as spending or income.
 */
export async function confirmImport(tx: Tx, c: Caller, input: ConfirmImport) {
  requireFeature(c, "file_import");
  if (!canAddTransactions(c)) throw forbidden("Viewers cannot import transactions.");
  const [acct] = await tx`SELECT id FROM accounts WHERE id = ${input.accountId} AND active`;
  if (!acct) throw notFound("That account");

  let lines: ImportedLine[];
  let rejected: Rejected[];
  let mapId: string | null = null;
  const pv = input.preview;
  if (pv.kind === "table") {
    if (!input.map) throw badInput("Choose which column is the date, the amount and the payee.");
    ({ lines, rejected } = applyMap(pv.rows, input.map, pv.firstLine));
    const [m] = await tx`INSERT INTO column_maps (tenant_id, source, layout_signature, mapping)
      VALUES (${c.tenantId}, 'file', ${pv.signature}, ${tx.json(input.map as never)})
      ON CONFLICT (tenant_id, layout_signature) DO UPDATE SET mapping = EXCLUDED.mapping, updated_at = now()
      RETURNING id`;
    mapId = m!.id as string;
  } else {
    ({ lines, rejected } = pv);
  }

  const [batch] = await tx`INSERT INTO import_batches (tenant_id, account_id, file_name, format, column_map_id, created_by, rows_read, rows_rejected)
    VALUES (${c.tenantId}, ${input.accountId}, ${input.fileName.slice(0, 200)}, ${pv.format}, ${mapId}, ${c.userId},
      ${lines.length + rejected.length}, ${rejected.length})
    RETURNING id`;
  const batchId = batch!.id as string;

  const rules = (await tx`SELECT category_id, payee_contains, amount_min_cents, amount_max_cents, account_id
      FROM categorization_rules WHERE active ORDER BY position, id`).map((r) => ({
    categoryId: r.category_id as string,
    payeeContains: (r.payee_contains as string | null) ?? null,
    amountMinCents: (r.amount_min_cents as bigint | null) ?? null,
    amountMaxCents: (r.amount_max_cents as bigint | null) ?? null,
    accountId: (r.account_id as string | null) ?? null,
  }));
  const cats = (await tx`SELECT id, name FROM categories WHERE active`).map((r) => ({ id: r.id as string, name: r.name as string }));

  const fps = fingerprints(lines.map((l) => ({ accountKey: input.accountId, postedDate: l.postedDate, amountCents: l.amountCents, payee: l.payee })));
  let added = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const cat = categorize({ payee: l.payee, amountCents: l.amountCents, accountId: input.accountId, fileCategory: l.category }, rules, cats);
    const ins = await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id,
        source, source_ref, fingerprint, pending, note, import_batch_id)
      VALUES (${c.tenantId}, ${input.accountId}, ${l.postedDate}, ${l.amountCents}, ${l.payee.slice(0, 200)}, ${normalizePayee(l.payee)},
        ${cat.categoryId}, 'file', ${l.sourceRef}, ${fps[i]!}, ${l.pending}, ${l.memo ? l.memo.slice(0, 500) : null}, ${batchId})
      ON CONFLICT (tenant_id, fingerprint) DO NOTHING RETURNING id`;
    if (ins.length) added += 1;
  }

  // Transfers: look at this batch's dates, three days either side, across every account.
  let transfers = 0;
  if (lines.length) {
    const dates = lines.map((l) => l.postedDate).sort();
    const cand = await tx`SELECT id, account_id, to_char(posted_date, 'YYYY-MM-DD') AS d, amount_cents FROM transactions
      WHERE (NOT transfer OR unpaired_card_payment) AND split_of IS NULL AND split_total_cents IS NULL AND posted_date BETWEEN (${dates[0]!}::date - 3) AND (${dates[dates.length - 1]!}::date + 3)`;
    const ids = detectTransfers(cand.map((t) => ({ id: t.id as string, accountId: t.account_id as string, postedDate: t.d as string, amountCents: t.amount_cents as bigint })));
    if (ids.size) {
      const r = await tx`UPDATE transactions SET transfer = true, unpaired_card_payment = false WHERE id IN ${tx([...ids])}`;
      transfers = r.count;
    }
  }

  await tx`UPDATE import_batches SET status = 'confirmed', confirmed_at = now(), rows_added = ${added}, rows_skipped = ${lines.length - added}
    WHERE id = ${batchId}`;
  await audit(tx, c, "import.confirm", { type: "import_batch", id: batchId }, null, { added, skipped: lines.length - added, rejected: rejected.length, transfers });
  await track(tx, c, "import.confirmed", { format: pv.format, count: added });
  return { batchId, added, skipped: lines.length - added, rejected, transfers };
}
