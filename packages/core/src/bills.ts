import { withTenant, type Sql, type Tx } from "@livingbudget/db";
import { simpleMail, type Mailer } from "@livingbudget/connectors";
import { addDays, detectRecurring, dueDates, FREQUENCIES, looksPaid, type Frequency, type HistoryCharge, type RecurringSuggestion } from "@livingbudget/engine";
import { processCaller, requireEdit, type Caller } from "./access.js";
import { audit } from "./audit.js";
import { noticeFooter, noticeRecipients } from "./alerts.js";
import { badInput } from "./errors.js";
import { checkAmount } from "./plans.js";
import { dateIn } from "./schedule.js";

// Recurring bills: commitments of kind 'bill' with a Bills screen. A person lists their bills,
// sees what is due in the next 30 days (and which look paid already), and can add a bill from
// a repeating charge the history shows. The figures on a suggestion come from the engine's
// detection over the household's own transactions; a person decides whether it is a bill.

export const UPCOMING_DAYS = 30;
// Default chosen here: reminders go out 3 days before the due date.
export const REMIND_DAYS_BEFORE = 3;
// Default chosen here: suggestions look back 13 months, so a yearly bill shows twice.
const HISTORY_DAYS = 400;

export { FREQUENCIES };
export const isFrequency = (v: unknown): v is Frequency => (FREQUENCIES as readonly string[]).includes(String(v));

export interface Bill {
  id: string;
  name: string;
  categoryId: string;
  category: string;
  amountCents: bigint;
  frequency: Frequency;
  startsOn: string;
  endsOn: string | null;
  matchPayee: string | null;
  locked: boolean;
  nextDue: string | null;
  paidBy: string | null;
  /** The debt this bill is the payment for, if any. */
  debtId: string | null;
}

export interface BillInput {
  name: string;
  categoryId: string;
  amountCents: bigint;
  frequency: string;
  startsOn: string;
  endsOn?: string | null;
  matchPayee?: string | null;
  /** Who in the household pays it. Left out: unchanged. */
  paidBy?: string | null;
}

const isoDate = (v: string | null | undefined, what: string): string => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw badInput(`Pick ${what}.`);
  return v;
};

function clean(input: BillInput) {
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) throw badInput("Use a name of 1 to 80 characters.");
  if (!isFrequency(input.frequency)) throw badInput("Pick how often it is due.");
  checkAmount(input.amountCents);
  if (input.amountCents <= 0n) throw badInput("Enter an amount above zero.");
  const startsOn = isoDate(input.startsOn, "the first due date");
  const endsOn = input.endsOn ? isoDate(input.endsOn, "a last date") : null;
  if (endsOn && endsOn < startsOn) throw badInput("The last date must be on or after the first due date.");
  const matchPayee = input.matchPayee?.trim() ? input.matchPayee.trim().toLowerCase().slice(0, 200) : null;
  const paidBy = input.paidBy === undefined ? undefined : input.paidBy?.trim().slice(0, 60) || null;
  return { name, frequency: input.frequency, amountCents: input.amountCents, startsOn, endsOn, matchPayee, paidBy, categoryId: input.categoryId };
}

/** A debt's payment is changed with its debt, so the two never disagree. */
async function refuseDebtBill(tx: Tx, id: string) {
  const [d] = await tx`SELECT name FROM debts WHERE bill_id = ${id} AND status = 'active'`;
  if (d) throw badInput(`This is the payment on ${d.name as string}. Change it on the Debts page.`);
}

async function checkCategory(tx: Tx, categoryId: string) {
  const [cat] = await tx`SELECT id FROM categories WHERE id = ${categoryId} AND active`;
  if (!cat) throw badInput("Pick a category.");
}

/** Active bills, soonest due first, as of `today` (the household's date). */
export async function listBills(tx: Tx, today: string): Promise<Bill[]> {
  const rows = await tx`SELECT b.id, b.name, b.category_id, c.name AS category, b.amount_cents, b.frequency,
      to_char(b.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(b.ends_on, 'YYYY-MM-DD') AS ends_on, b.match_payee, b.locked, b.paid_by, d.id AS debt_id
    FROM commitments b JOIN categories c ON c.id = b.category_id LEFT JOIN debts d ON d.bill_id = b.id AND d.status = 'active'
    WHERE b.kind = 'bill' AND b.active ORDER BY b.name, b.id`;
  const out = rows.map((r) => {
    const s = { startsOn: r.starts_on as string, endsOn: (r.ends_on as string | null) ?? null, frequency: r.frequency as Frequency };
    return {
      id: r.id as string,
      name: r.name as string,
      categoryId: r.category_id as string,
      category: r.category as string,
      amountCents: r.amount_cents as bigint,
      frequency: s.frequency,
      startsOn: s.startsOn,
      endsOn: s.endsOn,
      matchPayee: (r.match_payee as string | null) ?? null,
      locked: r.locked as boolean,
      nextDue: dueDates(s, today, addDays(today, 400))[0] ?? null,
      paidBy: (r.paid_by as string | null) ?? null,
      debtId: (r.debt_id as string | null) ?? null,
    };
  });
  return out.sort((a, b) => ((a.nextDue ?? "9") < (b.nextDue ?? "9") ? -1 : (a.nextDue ?? "9") > (b.nextDue ?? "9") ? 1 : 0));
}

export async function addBill(tx: Tx, c: Caller, input: BillInput, opts: { lock?: boolean } = {}): Promise<string> {
  requireEdit(c);
  const v = clean(input);
  await checkCategory(tx, v.categoryId);
  const lock = !!opts.lock && c.features.has("locked_commitments");
  const [r] = await tx`INSERT INTO commitments (tenant_id, category_id, name, kind, amount_cents, frequency, starts_on, ends_on, match_payee, paid_by, locked, locked_by, locked_at)
    VALUES (${c.tenantId}, ${v.categoryId}, ${v.name}, 'bill', ${v.amountCents}, ${v.frequency}, ${v.startsOn}, ${v.endsOn}, ${v.matchPayee}, ${v.paidBy ?? null},
      ${lock}, ${lock ? c.userId : null}, ${lock ? new Date() : null}) RETURNING id`;
  const id = r!.id as string;
  await audit(tx, c, "bill.create", { type: "commitment", id }, null, { name: v.name, amountCents: String(v.amountCents), frequency: v.frequency });
  return id;
}

export async function updateBill(tx: Tx, c: Caller, id: string, input: BillInput): Promise<void> {
  requireEdit(c);
  const v = clean(input);
  await checkCategory(tx, v.categoryId);
  await refuseDebtBill(tx, id);
  const [before] = await tx`SELECT name, amount_cents, frequency, locked, paid_by FROM commitments WHERE id = ${id} AND kind = 'bill' AND active`;
  if (!before) throw badInput("That bill was not found.");
  if (before.locked && (before.amount_cents as bigint) !== v.amountCents) throw badInput("This bill is locked. Unlock it to change the amount.");
  await tx`UPDATE commitments SET name = ${v.name}, category_id = ${v.categoryId}, amount_cents = ${v.amountCents}, frequency = ${v.frequency},
      starts_on = ${v.startsOn}, ends_on = ${v.endsOn}, match_payee = ${v.matchPayee},
      paid_by = ${v.paidBy === undefined ? (before.paid_by as string | null) : v.paidBy} WHERE id = ${id}`;
  await audit(tx, c, "bill.update", { type: "commitment", id },
    { name: before.name, amountCents: String(before.amount_cents), frequency: before.frequency },
    { name: v.name, amountCents: String(v.amountCents), frequency: v.frequency });
}

/** Stop a bill. It stays in the history (the app never deletes), it just no longer comes due. */
export async function stopBill(tx: Tx, c: Caller, id: string): Promise<void> {
  requireEdit(c);
  await refuseDebtBill(tx, id);
  const [r] = await tx`UPDATE commitments SET active = false, locked = false, locked_by = NULL, locked_at = NULL
    WHERE id = ${id} AND kind = 'bill' AND active RETURNING name`;
  if (!r) throw badInput("That bill was not found.");
  await audit(tx, c, "bill.stop", { type: "commitment", id }, { active: true }, { active: false });
}

/** Spending (money out, as positive cents) over the window, for detection and paid checks. */
async function charges(tx: Tx, from: string, to: string): Promise<HistoryCharge[]> {
  const rows = await tx`SELECT normalized_payee, payee, to_char(posted_date, 'YYYY-MM-DD') AS d, amount_cents, category_id FROM transactions
    WHERE posted_date >= ${from} AND posted_date <= ${to} AND amount_cents < 0 AND NOT transfer AND NOT pending
    ORDER BY posted_date, id`;
  return rows.map((r) => ({
    payee: (r.normalized_payee as string) || (r.payee as string).trim().toLowerCase(),
    label: (r.payee as string).trim() || (r.normalized_payee as string),
    postedDate: r.d as string,
    amountCents: -(r.amount_cents as bigint),
    categoryId: (r.category_id as string | null) ?? null,
  }));
}

export interface UpcomingBill {
  billId: string;
  name: string;
  category: string;
  amountCents: bigint;
  dueOn: string;
  paid: boolean;
}

/** Due dates in the next 30 days (and the last 5, so a just-missed one still shows), each marked paid when a matching charge is there. */
export async function upcomingBills(tx: Tx, today: string, bills?: Bill[]): Promise<UpcomingBill[]> {
  const list = bills ?? (await listBills(tx, today));
  const from = addDays(today, -5);
  const to = addDays(today, UPCOMING_DAYS);
  const recent = await charges(tx, addDays(from, -5), addDays(to, 3));
  const out: UpcomingBill[] = [];
  for (const b of list) {
    for (const due of dueDates(b, from, to)) {
      const paid = looksPaid({ categoryId: b.categoryId, payee: b.matchPayee, amountCents: b.amountCents }, due, recent);
      if (due < today && paid) continue;
      out.push({ billId: b.id, name: b.name, category: b.category, amountCents: b.amountCents, dueOn: due, paid });
    }
  }
  return out.sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.name < b.name ? -1 : 1));
}

/** Repeating charges that look like bills and are not one yet (or dismissed). */
export async function billSuggestions(tx: Tx, today: string, bills?: Bill[]): Promise<RecurringSuggestion[]> {
  const list = bills ?? (await listBills(tx, today));
  const skip = new Set<string>(list.map((b) => b.matchPayee).filter((p): p is string => !!p));
  for (const r of await tx`SELECT payee FROM bill_dismissals`) skip.add(r.payee as string);
  return detectRecurring(await charges(tx, addDays(today, -HISTORY_DAYS), today), today, skip).slice(0, 20);
}

/** Add a suggestion as a bill, with the figures the detection found (recomputed here, never sent by the page). */
export async function addSuggestedBill(tx: Tx, c: Caller, payee: string, today: string, categoryId: string | null, opts: { lock?: boolean } = {}): Promise<string> {
  requireEdit(c);
  const s = (await billSuggestions(tx, today)).find((x) => x.payee === payee);
  if (!s) throw badInput("That suggestion is no longer there.");
  const cat = categoryId || s.categoryId;
  if (!cat) throw badInput("Pick a category for this bill.");
  return addBill(tx, c, { name: s.label.slice(0, 80), categoryId: cat, amountCents: s.amountCents, frequency: s.frequency, startsOn: s.nextDue, matchPayee: s.payee }, opts);
}

export async function dismissSuggestion(tx: Tx, c: Caller, payee: string): Promise<void> {
  requireEdit(c);
  const p = payee.trim().slice(0, 200);
  if (!p) throw badInput("That suggestion is no longer there.");
  await tx`INSERT INTO bill_dismissals (tenant_id, payee, dismissed_by) VALUES (${c.tenantId}, ${p}, ${c.userId}) ON CONFLICT DO NOTHING`;
}

// ---------- Reminder pass (run by the scheduler) ----------

const hi = (name: string | null) => (name ? `Hi ${name.slice(0, 60)},` : "Hi,");
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

/**
 * For households on a plan with alerts: bills due in the next 3 days that do not look paid yet
 * get one reminder email each due date. The email names the bill and the date, never an amount.
 */
export async function billReminderTick(sql: Sql, mailer: Mailer, appUrl: string, now = new Date()): Promise<{ reminders: number; emails: number; failed: number }> {
  const out = { reminders: 0, emails: 0, failed: 0 };
  for (const t of await sql`SELECT tenant_id, timezone FROM lb_bill_tenants()`) {
    const tenantId = t.tenant_id as string;
    try {
      const found = await withTenant(sql, { tenantId }, async (tx) => {
        const c = await processCaller(tx, tenantId, "bill_reminders");
        if (!c.features.has("alerts")) return null;
        const today = dateIn(t.timezone as string, now);
        const soon = (await upcomingBills(tx, today)).filter((u) => !u.paid && u.dueOn >= today && u.dueOn <= addDays(today, REMIND_DAYS_BEFORE));
        const fresh: UpcomingBill[] = [];
        for (const u of soon) {
          const ins = await tx`INSERT INTO bill_reminders (tenant_id, commitment_id, due_on) VALUES (${tenantId}, ${u.billId}, ${u.dueOn})
            ON CONFLICT (commitment_id, due_on) DO NOTHING RETURNING id`;
          if (ins.length) fresh.push(u);
        }
        if (!fresh.length) return null;
        const [tn] = await tx`SELECT name FROM tenants`;
        return { fresh, tenant: tn!.name as string, people: await noticeRecipients(tx, "bill_reminders") };
      });
      if (!found) continue;
      out.reminders += found.fresh.length;
      const url = `${appUrl.replace(/\/$/, "")}/app/${tenantId}/bills`;
      const lines = found.fresh.map((u) => `${u.name.slice(0, 80)} is due ${longDate(u.dueOn)}.`);
      for (const p of found.people) {
        const foot = noticeFooter(appUrl, p.userId, tenantId, "bill_reminders");
        const mail = simpleMail(
          p.email,
          found.fresh.length === 1 ? `Bill due soon: ${found.fresh[0]!.name.slice(0, 60)}` : `${found.fresh.length} bills due soon`,
          [hi(p.name), `For ${found.tenant}:`, ...lines, foot.line],
          { label: "Open your bills", url },
        );
        if ((await mailer.send(foot.url ? { ...mail, unsubscribeUrl: foot.url } : mail)) === "sent") out.emails += 1;
      }
    } catch (e) {
      out.failed += 1;
      console.error("bill reminder pass failed", { tenantId, error: (e as Error).message });
    }
  }
  return out;
}
