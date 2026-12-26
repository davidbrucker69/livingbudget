import { randomBytes } from "node:crypto";
import type { Sql, Tx } from "@livingbudget/db";
import { escapeHtml, simpleMail, type Mailer } from "@livingbudget/connectors";
import { adminLog, type AdminCtx } from "./admin.js";
import { tokenHash } from "./auth.js";
import { MAILING_ADDRESS, oneLine } from "./email-blocks.js";
import { badInput, notFound } from "./errors.js";

// The email audience: everyone with an account plus the news list, with tags and segments
// (migration 0030). Budget figures and transactions are never used to pick people.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const num = (v: unknown) => Number(v ?? 0);

/** Work on the admin's own email tables. They open only while the live admin session is set. */
export async function asAdmin<T>(a: AdminCtx, work: (tx: Tx) => Promise<T>): Promise<T> {
  return (await a.sql.begin(async (tx) => {
    await tx`SELECT set_config('app.admin_hash', ${a.adminHash}, true)`;
    const [live] = await tx`SELECT lb_admin_live() AS ok`;
    if (!live?.ok) throw new Error("admin session required");
    return work(tx as unknown as Tx);
  })) as T;
}

export const cleanIds = (ids: readonly unknown[]): string[] => [...new Set(ids.filter((i): i is string => typeof i === "string" && UUID_RE.test(i)))].slice(0, 5000);

// ---------- Segments ----------

export type SegmentField = "kind" | "plan" | "workspace" | "interest" | "joined" | "seen" | "tag" | "got" | "opened" | "clicked";
export interface SegmentRule {
  field: SegmentField;
  op: "is" | "not";
  value: string;
}
export interface SegmentRules {
  match: "all" | "any";
  rules: SegmentRule[];
}
export interface Segment {
  id: string;
  name: string;
  rules: SegmentRules;
  /** An unsent email or an automation goes to it, so it cannot be deleted. */
  inUse: boolean;
}

/** What each rule may be set to. "days", "tag" and "email" are typed or picked. */
export const SEGMENT_CHOICES: Record<SegmentField, Record<string, string> | "days" | "tag" | "email"> = {
  kind: { account: "Has an account", contact: "On the news list only" },
  plan: { free: "Free", paid: "Any paid plan", personal_paid: "Personal", business_paid: "Business Single Entity", business_multi: "Business Multi-Entity", plugin_pro: "WordPress Pro" },
  workspace: { personal: "Household", business: "Business" },
  interest: { plugin: "WordPress plugin", licensing: "Licensing" },
  joined: "days",
  seen: "days",
  tag: "tag",
  got: "email",
  opened: "email",
  clicked: "email",
};

/** Check rules from a form. Refuses a rule that is not filled in, so a typo never widens who gets an email. */
export function cleanRules(raw: unknown): SegmentRules {
  const r = raw as { match?: unknown; rules?: unknown };
  const list = Array.isArray(r?.rules) ? (r.rules as Record<string, unknown>[]) : [];
  if (!list.length) throw badInput("Add at least one rule.");
  if (list.length > 10) throw badInput("Use at most 10 rules.");
  return {
    match: r.match === "any" ? "any" : "all",
    rules: list.map((x) => {
      const field = String(x.field) as SegmentField;
      const choice = Object.hasOwn(SEGMENT_CHOICES, field) ? SEGMENT_CHOICES[field] : null;
      const value = oneLine(x.value, 80);
      const ok =
        choice === "days" ? /^[1-9]\d{0,3}$/.test(value) : choice === "tag" ? value.length > 0 && value.length <= 40 : choice === "email" ? /^[a-z0-9-]{1,60}$/.test(value) : choice ? Object.hasOwn(choice, value) : false;
      if (!ok) throw badInput(choice === "days" ? "Type a number of days." : "Fill in every rule.");
      return { field, op: x.op === "not" ? "not" : "is", value };
    }),
  };
}

const segmentInUse = (tx: Tx) => tx`(EXISTS (SELECT 1 FROM emails e WHERE e.segment_id = g.id AND e.status <> 'sent') OR EXISTS (SELECT 1 FROM email_automations w WHERE w.segment_id = g.id))`;

export async function segments(a: AdminCtx): Promise<Segment[]> {
  const rows = await asAdmin(a, (tx) => tx`SELECT g.id, g.name, g.rules, ${segmentInUse(tx)} AS in_use FROM email_segments g ORDER BY lower(g.name), g.id`);
  return rows.map((r) => ({ id: r.id as string, name: r.name as string, rules: r.rules as SegmentRules, inUse: r.in_use as boolean }));
}

export async function saveSegment(a: AdminCtx, id: string | null, name: string, raw: unknown): Promise<string> {
  const rules = cleanRules(raw);
  const n = oneLine(name, 80);
  if (!n) throw badInput("Name the segment.");
  const [r] = await asAdmin(a, (tx) =>
    id && UUID_RE.test(id)
      ? tx`UPDATE email_segments SET name = ${n}, rules = ${tx.json(rules as never)}, updated_at = now() WHERE id = ${id} RETURNING id`
      : tx`INSERT INTO email_segments (name, rules) VALUES (${n}, ${tx.json(rules as never)}) RETURNING id`,
  );
  if (!r) throw notFound("That segment");
  await adminLog(a, "admin.segment_save", { type: "segment", id: r.id as string });
  return r.id as string;
}

/** Delete segments. One that an unsent email or an automation uses is kept, so that email never widens to everyone. */
export async function deleteSegments(a: AdminCtx, ids: readonly unknown[]): Promise<{ deleted: number; inUse: string[] }> {
  const want = cleanIds(ids);
  const out = await asAdmin(a, async (tx) => {
    const used = await tx`SELECT g.id, g.name FROM email_segments g WHERE g.id = ANY (${want}) AND ${segmentInUse(tx)}`;
    const free = want.filter((i) => !used.some((u) => u.id === i));
    await tx`UPDATE emails SET segment_id = NULL WHERE segment_id = ANY (${free}) AND status = 'sent'`;
    const gone = await tx`DELETE FROM email_segments WHERE id = ANY (${free}) RETURNING id`;
    return { deleted: gone.length, inUse: used.map((u) => u.name as string) };
  });
  if (out.deleted) await adminLog(a, "admin.segment_delete", null, { count: out.deleted });
  return out;
}

async function rulesOf(a: AdminCtx, segmentId: string | null): Promise<SegmentRules | null> {
  if (!segmentId) return null;
  const s = (await segments(a)).find((x) => x.id === segmentId);
  if (!s) throw notFound("That segment");
  return s.rules;
}

export type MemberStatus = "subscribed" | "unconfirmed" | "unsubscribed" | "bounced" | "complaint";
export type AudienceCounts = Record<MemberStatus, number>;

/** People by status, for everyone or for a segment. "subscribed" is who an email would go to. */
export async function audienceCounts(a: AdminCtx, segmentId: string | null = null): Promise<AudienceCounts> {
  const rules = await rulesOf(a, segmentId);
  const out: AudienceCounts = { subscribed: 0, unconfirmed: 0, unsubscribed: 0, bounced: 0, complaint: 0 };
  for (const r of await a.sql`SELECT * FROM lb_admin_news_counts(${a.adminHash}, ${rules ? a.sql.json(rules as never) : null})`) out[r.status as MemberStatus] = num(r.n);
  return out;
}

// ---------- People ----------

export interface AudienceMember {
  id: string;
  kind: "account" | "contact";
  email: string;
  name: string | null;
  joinedAt: Date;
  status: MemberStatus;
  tags: string[];
}

export interface AudienceQuery {
  search?: string | null;
  status?: string | null;
  tag?: string | null;
  segmentId?: string | null;
  /** email, name, or when they joined. */
  sort?: string;
  desc?: boolean;
  limit?: number;
  offset?: number;
}

export async function audience(a: AdminCtx, q: AudienceQuery = {}): Promise<{ people: AudienceMember[]; total: number }> {
  // A tag filter and a segment are both rules; a segment wins when both are asked for.
  const rules = q.segmentId ? await rulesOf(a, q.segmentId) : q.tag ? { match: "all", rules: [{ field: "tag", op: "is", value: q.tag }] } : null;
  const rows = await a.sql`SELECT * FROM lb_admin_news_people(${a.adminHash}, ${oneLine(q.search, 120) || null}, ${q.status || null}, ${rules ? a.sql.json(rules as never) : null}, ${q.sort ?? ""}, ${q.desc ?? true}, ${q.limit ?? 50}, ${q.offset ?? 0})`;
  return {
    total: num(rows[0]?.total),
    people: rows.map((r) => ({ id: r.member_id, kind: r.kind, email: r.email, name: r.name, joinedAt: new Date(r.joined_at), status: r.status, tags: r.tags })),
  };
}

/** Tags in use, with how many people have each. */
export async function audienceTags(a: AdminCtx): Promise<{ tag: string; people: number }[]> {
  return (await asAdmin(a, (tx) => tx`SELECT tag, count(*) AS n FROM member_tags GROUP BY tag ORDER BY lower(tag)`)).map((r) => ({ tag: r.tag as string, people: num(r.n) }));
}

const cleanTag = (t: unknown) => {
  const v = oneLine(t, 41);
  if (!v || v.length > 40) throw badInput("Type a tag of 1 to 40 letters.");
  return v;
};

export async function tagPeople(a: AdminCtx, ids: readonly unknown[], tag: unknown): Promise<number> {
  const want = cleanIds(ids);
  const t = cleanTag(tag);
  if (!want.length) throw badInput("Pick at least one person.");
  await asAdmin(a, (tx) => tx`INSERT INTO member_tags (member_id, tag) SELECT x, ${t} FROM unnest(${want}::uuid[]) x ON CONFLICT DO NOTHING`);
  await adminLog(a, "admin.audience_tag", { type: "tag", id: t }, { count: want.length });
  return want.length;
}

export async function untagPeople(a: AdminCtx, ids: readonly unknown[], tag: unknown): Promise<number> {
  const want = cleanIds(ids);
  const t = cleanTag(tag);
  if (!want.length) throw badInput("Pick at least one person.");
  await a.sql`SELECT lb_admin_news_untag(${a.adminHash}, ${want}, ${t})`;
  await adminLog(a, "admin.audience_untag", { type: "tag", id: t }, { count: want.length });
  return want.length;
}

/** Turn news emails off for people who asked some other way, such as by reply. */
export async function unsubscribePeople(a: AdminCtx, ids: readonly unknown[]): Promise<number> {
  const want = cleanIds(ids);
  if (!want.length) throw badInput("Pick at least one person.");
  const [r] = await a.sql`SELECT lb_admin_news_unsubscribe(${a.adminHash}, ${want}) AS n`;
  await adminLog(a, "admin.audience_unsubscribe", null, { count: num(r!.n) });
  return num(r!.n);
}

/** Remove people from the news list. Accounts are left alone: they are deleted from People. */
export async function deleteContacts(a: AdminCtx, ids: readonly unknown[]): Promise<{ deleted: number; accounts: number }> {
  const want = cleanIds(ids);
  if (!want.length) throw badInput("Pick at least one person.");
  const deleted = await asAdmin(a, async (tx) => {
    const gone = await tx`DELETE FROM news_contacts WHERE id = ANY (${want}) RETURNING id`;
    await tx`DELETE FROM member_tags WHERE member_id = ANY (${gone.map((g) => g.id as string)})`;
    return gone.length;
  });
  await adminLog(a, "admin.audience_delete", null, { count: deleted });
  return { deleted, accounts: want.length - deleted };
}

const MAX_IMPORT = 5000;
export interface ImportResult {
  added: number;
  already: number;
  /** Unsubscribed or bounced before, so left out. */
  blocked: number;
  /** Asked only for a Budget Checkup report, so left out. */
  leads: number;
  /** Rows with no usable email address. */
  bad: number;
}

/** Read emails and names out of rows from a file or a paste: the first cell with an address, and the name column or the cell beside it. */
export function readPeople(rows: readonly (readonly string[])[]): { people: { email: string; name: string }[]; bad: number } {
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const hasHead = !head.some((h) => EMAIL.test(h));
  const col = (...names: string[]) => (hasHead ? head.findIndex((h) => names.includes(h)) : -1);
  const first = col("first name", "firstname", "first_name", "fname");
  const last = col("last name", "lastname", "last_name", "lname");
  const full = col("name", "full name");
  const people: { email: string; name: string }[] = [];
  let bad = 0;
  for (const r of hasHead ? rows.slice(1) : rows) {
    if (!r.some((c) => c.trim())) continue;
    const at = r.findIndex((c) => EMAIL.test(c.trim()));
    const email = at < 0 ? "" : r[at]!.trim().toLowerCase();
    if (!email || email.length > 254) {
      bad += 1;
      continue;
    }
    const cell = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
    const name = hasHead ? [cell(first), cell(last)].filter(Boolean).join(" ") || cell(full) : cell(at + 1) || cell(at - 1);
    people.push({ email, name: oneLine(name, 120) });
  }
  return { people, bad };
}

/** Add people who asked to hear from Living Budget. The admin must say that they did. */
export async function importPeople(a: AdminCtx, rows: readonly (readonly string[])[], opts: { tag?: string | null; agreed: boolean; source: "import" | "added" }): Promise<ImportResult> {
  if (!opts.agreed) throw badInput("Check the box to say these people asked for news from Living Budget. Nobody was added.");
  const { people, bad } = readPeople(rows);
  if (!people.length) throw badInput("No email addresses were found. Nobody was added.");
  if (people.length > MAX_IMPORT) throw badInput(`Add at most ${MAX_IMPORT.toLocaleString("en-US")} people at a time. Nobody was added.`);
  const tags = opts.tag?.trim() ? [cleanTag(opts.tag)] : [];
  const [r] = await a.sql`SELECT * FROM lb_admin_news_import(${a.adminHash}, ${a.sql.json(people)}, ${opts.source}, ${tags})`;
  const out = { added: num(r!.added), already: num(r!.already), blocked: num(r!.blocked), leads: num(r!.leads), bad };
  await adminLog(a, "admin.audience_import", null, { ...out });
  return out;
}

// ---------- The public news form ----------

/**
 * Ask to join the news list. A confirming email goes out; nothing else is sent until the
 * person uses its link. The page's answer is the same whatever happens here.
 */
export async function newsSignup(sql: Sql, mailer: Mailer, input: { email: string; name: string; ip: string | null }, appUrl: string): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw badInput("Enter an email address.");
  if (!mailer.live) return;
  const token = randomBytes(32).toString("base64url");
  const [r] = await sql`SELECT lb_news_signup(${email}, ${oneLine(input.name, 120)}, ${tokenHash(token)}, ${input.ip}) AS go`;
  if (!r?.go) return;
  const mail = simpleMail(
    email,
    "Confirm your email for Living Budget news",
    ["Someone, we hope you, asked for news emails from Living Budget at this address.", "Use the button to say yes. The link works for 7 days.", "If it was not you, do nothing. You will not get any news emails."],
    { label: "Yes, send me news", url: `${appUrl.replace(/\/$/, "")}/news/confirm?t=${token}` },
  );
  await mailer.send({ ...mail, text: `${mail.text}\n${MAILING_ADDRESS}`, html: `${mail.html}<p style="color:#6a5069;font-size:13px">${escapeHtml(MAILING_ADDRESS)}</p>` });
}

export async function newsConfirm(sql: Sql, token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return false;
  const [r] = await sql`SELECT lb_news_confirm(${tokenHash(token)}) AS ok`;
  return Boolean(r?.ok);
}
