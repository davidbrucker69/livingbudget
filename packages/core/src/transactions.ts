import { randomUUID } from "node:crypto";
import type { Tx } from "@livingbudget/db";
import { normalizePayee } from "@livingbudget/ingest";
import { canAddTransactions, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { badInput, forbidden } from "./errors.js";

// Add, edit, delete and split transactions. Anyone who may add transactions (owners, editors,
// contributors) may do these. A transaction from a bank or a file keeps what the bank said
// (date, amount, payee, account); a person changes its category, note and split. A
// transaction a person typed in can be changed in full, or removed.

const MAX = 100_000_000_000n;
export const MAX_SPLIT_PARTS = 10;

export interface TransactionInput {
  accountId: string;
  date: string;
  payee: string;
  /** Signed: money in positive, money out negative. */
  amountCents: bigint;
  categoryId?: string | null;
  note?: string | null;
}

const may = (c: Caller) => {
  if (!canAddTransactions(c)) throw forbidden("Viewers cannot change transactions.");
};

async function clean(tx: Tx, input: TransactionInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(`${input.date}T00:00:00Z`))) throw badInput("Pick a date.");
  const payee = input.payee.trim();
  if (payee.length < 1 || payee.length > 200) throw badInput("Enter who it was paid to or from (up to 200 characters).");
  if (typeof input.amountCents !== "bigint" || input.amountCents === 0n || input.amountCents > MAX || input.amountCents < -MAX) throw badInput("Enter an amount.");
  const [a] = await tx`SELECT id FROM accounts WHERE id = ${input.accountId} AND active`;
  if (!a) throw badInput("Pick an account.");
  const categoryId = input.categoryId || null;
  if (categoryId) {
    const [cat] = await tx`SELECT id FROM categories WHERE id = ${categoryId} AND active`;
    if (!cat) throw badInput("That category was not found.");
  }
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note && note.length > 500) throw badInput("Keep the note to 500 characters.");
  return { ...input, payee, categoryId, note };
}

export async function addTransaction(tx: Tx, c: Caller, input: TransactionInput): Promise<string> {
  may(c);
  const v = await clean(tx, input);
  const [r] = await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, note, source, fingerprint)
    VALUES (${c.tenantId}, ${v.accountId}, ${v.date}, ${v.amountCents}, ${v.payee}, ${normalizePayee(v.payee)}, ${v.categoryId}, ${v.note}, 'manual', ${`manual:${randomUUID()}`})
    RETURNING id`;
  const id = r!.id as string;
  await audit(tx, c, "transaction.create", { type: "transaction", id }, null, { date: v.date, amountCents: String(v.amountCents) });
  return id;
}

async function row(tx: Tx, id: string) {
  const [t] = await tx`SELECT id, source, split_of, split_total_cents, amount_cents, to_char(posted_date, 'YYYY-MM-DD') AS d, payee, account_id, transfer, note
    FROM transactions WHERE id = ${id}`;
  if (!t) throw badInput("That transaction was not found.");
  return t;
}

/** Change a transaction a person typed in. Not a split part; a split keeps its amount. */
export async function editTransaction(tx: Tx, c: Caller, id: string, input: TransactionInput): Promise<void> {
  may(c);
  const t = await row(tx, id);
  if (t.source !== "manual" || t.split_of) throw badInput("Only a transaction you added can be changed this way. Change its category, note or split instead.");
  const v = await clean(tx, input);
  if (t.split_total_cents !== null) {
    if ((t.split_total_cents as bigint) !== v.amountCents || t.account_id !== v.accountId) throw badInput("This transaction is split. Undo the split to change its amount or account.");
    await tx`UPDATE transactions SET posted_date = ${v.date}, payee = ${v.payee}, normalized_payee = ${normalizePayee(v.payee)}, note = ${v.note} WHERE id = ${id}`;
    await tx`UPDATE transactions SET posted_date = ${v.date}, payee = ${v.payee}, normalized_payee = ${normalizePayee(v.payee)} WHERE split_of = ${id}`;
  } else {
    await tx`UPDATE transactions SET account_id = ${v.accountId}, posted_date = ${v.date}, amount_cents = ${v.amountCents}, payee = ${v.payee},
        normalized_payee = ${normalizePayee(v.payee)}, category_id = ${v.categoryId}, note = ${v.note} WHERE id = ${id}`;
  }
  await audit(tx, c, "transaction.edit", { type: "transaction", id },
    { date: t.d, amountCents: String(t.amount_cents), payee: t.payee },
    { date: v.date, amountCents: String(v.amountCents), payee: v.payee });
}

/** A note on any transaction. */
export async function setTransactionNote(tx: Tx, c: Caller, id: string, note: string | null): Promise<void> {
  may(c);
  await row(tx, id);
  const n = note?.trim() ? note.trim() : null;
  if (n && n.length > 500) throw badInput("Keep the note to 500 characters.");
  await tx`UPDATE transactions SET note = ${n} WHERE id = ${id}`;
}

/** Remove a transaction a person typed in, with its split parts. */
export async function deleteTransaction(tx: Tx, c: Caller, id: string): Promise<void> {
  may(c);
  const t = await row(tx, id);
  if (t.source !== "manual" || t.split_of) throw badInput("Only a transaction you added can be removed.");
  const [r] = await tx`SELECT lb_transaction_delete(${id}) AS ok`;
  if (!r?.ok) throw badInput("That transaction was not found.");
  await audit(tx, c, "transaction.delete", { type: "transaction", id }, { date: t.d, amountCents: String(t.amount_cents), payee: t.payee }, null);
}

export interface SplitPart {
  categoryId: string | null;
  /** The part's size, positive; it takes the sign of the transaction. */
  amountCents: bigint;
}

/**
 * Split a transaction across categories (2 to 10 parts that add up to the whole amount). The
 * original row becomes the first part; a split can be split again, which replaces the parts.
 */
export async function splitTransaction(tx: Tx, c: Caller, id: string, parts: SplitPart[]): Promise<void> {
  may(c);
  const t = await row(tx, id);
  if (t.split_of) throw badInput("That is part of a split. Change the split from the original transaction.");
  if (t.transfer) throw badInput("A transfer cannot be split.");
  const whole = (t.split_total_cents as bigint | null) ?? (t.amount_cents as bigint);
  const sign = whole < 0n ? -1n : 1n;
  const mag = whole * sign;
  const list = parts.filter((p) => p.amountCents !== 0n);
  if (list.length < 2 || list.length > MAX_SPLIT_PARTS) throw badInput(`Split into 2 to ${MAX_SPLIT_PARTS} parts.`);
  if (list.some((p) => p.amountCents < 0n)) throw badInput("Enter each part as a positive amount.");
  const sum = list.reduce((a, p) => a + p.amountCents, 0n);
  if (sum !== mag) throw badInput(`The parts add up to ${fmt(sum)}, not ${fmt(mag)}.`);
  const catIds = [...new Set(list.map((p) => p.categoryId).filter((x): x is string => !!x))];
  if (catIds.length) {
    const found = await tx`SELECT id FROM categories WHERE active AND id IN ${tx(catIds)}`;
    if (found.length !== catIds.length) throw badInput("That category was not found.");
  }
  if (t.split_total_cents !== null) await tx`SELECT lb_transaction_unsplit(${id})`;
  const [first, ...rest] = list;
  await tx`UPDATE transactions SET amount_cents = ${first!.amountCents * sign}, split_total_cents = ${whole}, category_id = ${first!.categoryId} WHERE id = ${id}`;
  let n = 1;
  for (const p of rest) {
    await tx`INSERT INTO transactions (tenant_id, account_id, posted_date, amount_cents, payee, normalized_payee, category_id, source, fingerprint, split_of, one_time)
      SELECT tenant_id, account_id, posted_date, ${p.amountCents * sign}, payee, normalized_payee, ${p.categoryId}, 'manual', ${`split:${id}:${n++}:${randomUUID()}`}, id, one_time
      FROM transactions WHERE id = ${id}`;
  }
  await audit(tx, c, "transaction.split", { type: "transaction", id }, null, { parts: list.map((p) => ({ categoryId: p.categoryId, amountCents: String(p.amountCents * sign) })) });
}

export async function unsplitTransaction(tx: Tx, c: Caller, id: string): Promise<void> {
  may(c);
  const t = await row(tx, id);
  if (t.split_total_cents === null) throw badInput("That transaction is not split.");
  await tx`SELECT lb_transaction_unsplit(${id})`;
  await audit(tx, c, "transaction.unsplit", { type: "transaction", id }, null, { amountCents: String(t.split_total_cents) });
}

function fmt(c: bigint): string {
  return `$${(c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${(c % 100n).toString().padStart(2, "0")}`;
}
