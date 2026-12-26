import { createHmac, hkdfSync, randomUUID, timingSafeEqual } from "node:crypto";
import type { Sql, Tx } from "@livingbudget/db";
import type { Mail, Mailer, MailEvent } from "@livingbudget/connectors";
import { adminLog, type AdminCtx } from "./admin.js";
import { newsUnsubscribeUrl } from "./alerts.js";
import { UUID_RE, asAdmin, audienceCounts, cleanIds, saveSegment } from "./audience.js";
import { STARTERS, checkEmail, cleanBlocks, mergeName, oneLine, renderEmail, type EmailWords } from "./email-blocks.js";
import { badInput, notFound } from "./errors.js";

// Campaign (news) emails, written in /admin/campaigns. An admin sends or schedules each one;
// the scheduler then sends it, along with any automation that is on. Every email has the
// business mailing address and an unsubscribe link, and refuses to go out without them. Who
// gets one, and the at-most-once rule, are in migration 0030.

export type EmailStatus = "draft" | "scheduled" | "sending" | "paused" | "sent";

export interface Email extends EmailWords {
  id: string;
  key: string;
  kind: "campaign" | "step" | "template";
  name: string;
  segmentId: string | null;
  sentTo: string | null;
  status: EmailStatus;
  scheduledAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  archivedAt: Date | null;
  automationId: string | null;
  delayDays: number | null;
  updatedAt: Date;
}

const date = (v: unknown) => (v ? new Date(v as string) : null);
const num = (v: unknown) => Number(v ?? 0);

const words = (r: Record<string, unknown>): EmailWords => ({ subject: r.subject as string, subjectB: r.subject_b as string, preview: r.preview as string, blocks: cleanBlocks(r.blocks), why: r.why as string });

export const emailRow = (r: Record<string, unknown>): Email => ({
  ...words(r),
  id: r.id as string,
  key: r.key as string,
  kind: r.kind as Email["kind"],
  name: r.name as string,
  segmentId: (r.segment_id as string) ?? null,
  sentTo: (r.sent_to as string) ?? null,
  status: r.status as EmailStatus,
  scheduledAt: date(r.scheduled_at),
  startedAt: date(r.started_at),
  finishedAt: date(r.finished_at),
  archivedAt: date(r.archived_at),
  automationId: (r.automation_id as string) ?? null,
  delayDays: r.delay_days === null ? null : num(r.delay_days),
  updatedAt: new Date(r.updated_at as string),
});

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

/** Campaigns or templates, the next to go out first, then the newest. Archived ones only when asked for. */
export async function listEmails(a: AdminCtx, q: { kind?: "campaign" | "template"; search?: string; status?: string; archived?: boolean } = {}): Promise<Email[]> {
  const s = oneLine(q.search, 120);
  const rows = await asAdmin(
    a,
    (tx) => tx`SELECT * FROM emails WHERE kind = ${q.kind ?? "campaign"}
      AND (archived_at IS NOT NULL) = ${q.archived ?? false}
      AND (${!s} OR name ILIKE ${like(s)} OR subject ILIKE ${like(s)})
      AND (${!q.status} OR status = ${q.status ?? ""})
      ORDER BY status = 'sending' DESC, status = 'paused' DESC, status = 'scheduled' DESC, status = 'draft' DESC,
        CASE WHEN status = 'scheduled' THEN scheduled_at END, coalesce(finished_at, updated_at) DESC, name LIMIT 500`,
  );
  return rows.map(emailRow);
}

async function oneEmail(tx: Tx, id: string): Promise<Email> {
  const [r] = UUID_RE.test(id) ? await tx`SELECT * FROM emails WHERE id = ${id}` : [];
  if (!r) throw notFound("That email");
  return emailRow(r);
}

export const getEmail = (a: AdminCtx, id: string): Promise<Email> => asAdmin(a, (tx) => oneEmail(tx, id));

/**
 * Start an email from a starter ("letter"), or as a copy of any other email or template (its
 * id). A step joins the end of its automation, which must be off so a half-written email
 * never goes out.
 */
export async function createEmail(a: AdminCtx, input: { from: string; kind?: Email["kind"]; name?: string; automationId?: string }): Promise<string> {
  const starter = STARTERS.find((s) => s.id === input.from);
  const id = await asAdmin(a, async (tx) => {
    const src = starter ? null : await oneEmail(tx, input.from);
    const w: EmailWords = src ?? { subjectB: "", why: "", ...starter!.words };
    const kind = input.kind ?? "campaign";
    const copy = src && src.kind === kind && kind === "campaign";
    const name = oneLine(input.name, 120) || (copy ? `Copy of ${src.name}`.slice(0, 120) : src ? src.name : "New email");
    const newId = randomUUID();
    let position: number | null = null;
    if (kind === "step") {
      const [auto] = await tx`SELECT is_on, (SELECT coalesce(max(position), 0) + 1 FROM emails WHERE automation_id = w.id) AS next FROM email_automations w WHERE id = ${input.automationId ?? null} FOR UPDATE`;
      if (!auto) throw notFound("That automation");
      if (auto.is_on) throw badInput("Turn the automation off before you add an email to it.");
      position = num(auto.next);
      if (position > 20) throw badInput("An automation can have at most 20 emails.");
    }
    await tx`INSERT INTO emails (id, key, kind, name, subject, subject_b, preview, blocks, why, segment_id, automation_id, position, delay_days)
      VALUES (${newId}, ${`${kind[0]}-${newId}`}, ${kind}, ${name}, ${w.subject}, ${w.subjectB}, ${w.preview}, ${tx.json(w.blocks as never)}, ${w.why},
        ${kind === "campaign" ? (src?.segmentId ?? null) : null}, ${kind === "step" ? input.automationId! : null}, ${position}, ${kind === "step" ? (position === 1 ? 0 : 3) : null})`;
    return newId;
  });
  await adminLog(a, "admin.email_create", { type: "email", id });
  return id;
}

export interface EmailInput extends EmailWords {
  name: string;
  segmentId: string | null;
  delayDays: number | null;
}

/** Save the words. A campaign can be changed only while it is a draft; a step any time, if what is saved could be sent. */
export async function saveEmail(a: AdminCtx, id: string, raw: Record<string, unknown>, appUrl: string): Promise<void> {
  const w: EmailWords = { subject: oneLine(raw.subject, 200), subjectB: oneLine(raw.subjectB, 200), preview: oneLine(raw.preview, 250), why: oneLine(raw.why, 300), blocks: cleanBlocks(raw.blocks) };
  const name = oneLine(raw.name, 120) || w.subject.slice(0, 120) || "New email";
  const segment = typeof raw.segmentId === "string" && UUID_RE.test(raw.segmentId) ? raw.segmentId : null;
  const delay = Number(raw.delayDays ?? 0);
  if (!Number.isInteger(delay) || delay < 0 || delay > 365) throw badInput("Wait 0 to 365 days.");
  await asAdmin(a, async (tx) => {
    const e = await oneEmail(tx, id);
    if (e.kind === "step") {
      const [auto] = await tx`SELECT is_on FROM email_automations WHERE id = ${e.automationId} FOR UPDATE`;
      const stop = auto?.is_on ? checkEmail(w, appUrl).find((c) => c.level === "stop") : null;
      if (stop) throw badInput(`Not saved, because this automation is on. ${stop.message}`);
    }
    const [r] = await tx`UPDATE emails SET name = ${name}, subject = ${w.subject}, subject_b = ${w.subjectB}, preview = ${w.preview}, blocks = ${tx.json(w.blocks as never)}, why = ${w.why},
        segment_id = ${e.kind === "campaign" ? segment : null}, delay_days = ${e.kind === "step" ? delay : null}, updated_at = now()
      WHERE id = ${id} AND status = 'draft' AND archived_at IS NULL RETURNING id`;
    if (!r) throw badInput("This email is not a draft, so it was not changed.");
  });
}

/** Archive or bring back. One that is scheduled or going out is left alone. */
export async function archiveEmails(a: AdminCtx, ids: readonly unknown[], archived: boolean): Promise<string[]> {
  const want = cleanIds(ids);
  const rows = await asAdmin(a, (tx) => tx`UPDATE emails SET archived_at = ${archived ? new Date() : null} WHERE id = ANY (${want}) AND kind <> 'step' AND status IN ('draft', 'sent') AND (archived_at IS NULL) = ${archived} RETURNING id`);
  return rows.map((r) => r.id as string);
}

/** Delete unsent emails for good. One that has gone out to anyone stays as a record, and so does a step of an automation that is on. */
export async function deleteEmails(a: AdminCtx, ids: readonly unknown[]): Promise<number> {
  const want = cleanIds(ids);
  const sentKeys = [...(await allResults(a)).keys()];
  const rows = await asAdmin(
    a,
    (tx) => tx`DELETE FROM emails e WHERE e.id = ANY (${want}) AND e.status = 'draft' AND NOT (e.key = ANY (${sentKeys}))
      AND NOT EXISTS (SELECT 1 FROM email_automations w WHERE w.id = e.automation_id AND w.is_on) RETURNING e.id`,
  );
  if (rows.length) await adminLog(a, "admin.email_delete", null, { count: rows.length });
  return rows.length;
}

// ---------- Making one person's email ----------

function linkKey(raw = process.env.LB_SEAL_KEY): Buffer | null {
  if (!raw || raw.trim().length < 32) return null;
  return Buffer.from(hkdfSync("sha256", Buffer.from(raw.trim()), Buffer.alloc(0), "livingbudget:email-links", 32));
}
const sign = (key: Buffer, body: string) => createHmac("sha256", key).update(body).digest("base64url").slice(0, 32);

function trackToken(key: Buffer, campaign: string, member: string, url: string | null): string {
  const body = Buffer.from(JSON.stringify([campaign, member, url])).toString("base64url");
  return `${body}.${sign(key, body)}`;
}

/** Read an open or click address made by this server. Null for anything else, so it can never send a visitor to a made-up address. */
export function readTrackToken(token: string, raw?: string): { campaign: string; member: string; url: string | null } | null {
  const key = linkKey(raw);
  const [body, sig] = token.split(".");
  if (!key || !body || !sig) return null;
  const want = sign(key, body);
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  const [campaign, member, url] = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as [string, string, string | null];
  return { campaign, member, url };
}

export interface Recipient {
  memberId: string;
  email: string;
  name: string | null;
  variant?: "a" | "b";
}

/** The email for one person. Throws when no unsubscribe link can be made. A test (track false) counts nothing. */
export function campaignMail(e: EmailWords & { key: string }, to: Recipient, appUrl: string, opts: { track: boolean; sealKey?: string } = { track: true }): Mail {
  const page = newsUnsubscribeUrl(appUrl, to.memberId, opts.track ? e.key : null, opts.sealKey);
  const key = linkKey(opts.sealKey);
  if (!page || !key) throw badInput("Unsubscribe links are not set up on this server (LB_SEAL_KEY), so campaign email is off.");
  const base = appUrl.replace(/\/$/, "");
  const { html, text } = renderEmail(e, {
    appUrl,
    name: to.name,
    unsubscribeUrl: page,
    ...(opts.track ? { track: (url: string) => `${base}/api/e/c/${trackToken(key, e.key, to.memberId, url)}`, openUrl: `${base}/api/e/o/${trackToken(key, e.key, to.memberId, null)}` } : {}),
  });
  return {
    to: to.email,
    subject: mergeName(to.variant === "b" && e.subjectB ? e.subjectB : e.subject, to.name),
    text,
    html,
    // The mail app's own unsubscribe button posts to the API; the footer link opens a page.
    unsubscribeUrl: page.replace("/unsubscribe?", "/api/unsubscribe?"),
    ...(opts.track ? { ids: { lb_campaign: e.key, lb_member: to.memberId } } : {}),
  };
}

/** Send one copy to the admin's own email. It is not counted as a campaign send. */
export async function sendCampaignTest(a: AdminCtx, mailer: Mailer, id: string, email: string, appUrl: string): Promise<boolean> {
  const e = await getEmail(a, id);
  const subjects = e.subjectB ? (["a", "b"] as const) : (["a"] as const);
  let r: "sent" | "not_sent" = "not_sent";
  for (const variant of subjects) {
    const mail = campaignMail(e, { memberId: a.userId, email, name: null, variant }, appUrl, { track: false });
    r = await mailer.send({ ...mail, subject: `[Test] ${mail.subject}` });
  }
  await adminLog(a, "admin.campaign_test", { type: "email", id }, { outcome: r });
  return r === "sent";
}

// ---------- Sending ----------

/** Send now (at null) or at a set time. Checks the words, the links and that someone would get it. */
export async function scheduleEmail(a: AdminCtx, mailer: Mailer, id: string, at: Date | null, appUrl: string): Promise<void> {
  if (!mailer.live) throw badInput("Email is not set up on this server, so nothing was sent.");
  const e = await getEmail(a, id);
  const stop = checkEmail(e, appUrl).find((c) => c.level === "stop");
  if (stop) throw badInput(`Not sent. ${stop.message}`);
  // Fails here, before anyone is in line, when unsubscribe links cannot be made.
  campaignMail(e, { memberId: a.userId, email: "check@example.test", name: null }, appUrl);
  if (at && at.getTime() < Date.now()) throw badInput("That time has passed. Pick a later one, or send it now.");
  if (at && at.getTime() > Date.now() + 366 * 86_400_000) throw badInput("Pick a time within a year.");
  if (!at && !(await audienceCounts(a, e.segmentId)).subscribed) throw badInput("Nobody would get this email yet, so it was not sent.");
  // Saving changes updated_at, so words changed since the check are not sent unchecked.
  const [r] = await asAdmin(
    a,
    (tx) => tx`UPDATE emails SET status = 'scheduled', scheduled_at = coalesce(${at}::timestamptz, now()) WHERE id = ${id} AND kind = 'campaign' AND status = 'draft' AND archived_at IS NULL
      AND date_trunc('milliseconds', updated_at) = ${e.updatedAt} RETURNING id`,
  );
  if (!r) throw badInput("This email changed or was already sent. Look it over and try again.");
  await adminLog(a, at ? "admin.campaign_schedule" : "admin.campaign_send", { type: "email", id }, at ? { at: at.toISOString() } : null);
}

const MOVES = {
  /** Back to a draft before it starts. */
  unschedule: { from: "scheduled", to: "draft" },
  pause: { from: "sending", to: "paused" },
  resume: { from: "paused", to: "sending" },
  /** Stop for good: people still waiting never get it. */
  stop: { from: "paused", to: "sent" },
} as const;
export type EmailMove = keyof typeof MOVES;
export const isEmailMove = (v: string): v is EmailMove => Object.hasOwn(MOVES, v);

export async function moveEmail(a: AdminCtx, id: string, move: EmailMove): Promise<void> {
  const { from, to } = MOVES[move];
  const [r] = UUID_RE.test(id)
    ? await asAdmin(a, (tx) => tx`UPDATE emails SET status = ${to}, scheduled_at = CASE WHEN ${to === "draft"} THEN NULL ELSE scheduled_at END, finished_at = CASE WHEN ${to === "sent"} THEN now() END WHERE id = ${id} AND status = ${from} RETURNING key`)
    : [];
  if (!r) throw badInput("This email has moved on since the page opened. Look at it again.");
  if (move === "stop") await a.sql`SELECT lb_admin_news_clear_line(${a.adminHash}, ${[r.key as string]})`;
  await adminLog(a, `admin.campaign_${move}`, { type: "email", id });
}

/** Defaults: one run sends at most 200 emails or runs 45 seconds, whichever is first; the next run (every 15 minutes) goes on. */
const MAX_PER_RUN = 200;
const RUN_MS = 45_000;
/** Stop after this many refusals in a row: the mail service is having a problem. */
const MAX_REFUSALS = 3;

export interface CampaignRun {
  sent: number;
  failed: number;
  /** The mail service itself refused: too many today, a bad key, or it is down. The rest wait for the next run. */
  stoppedEarly: boolean;
}

/** Send everything that is due: campaigns whose time has come, and automations that are on. Safe to run twice at once. */
export async function runDueEmails(sql: Sql, mailer: Mailer, appUrl: string, opts: { max?: number; ms?: number } = {}): Promise<CampaignRun> {
  const out: CampaignRun = { sent: 0, failed: 0, stoppedEarly: false };
  if (!mailer.live || !linkKey()) return out;
  const due = await sql`SELECT * FROM lb_email_due()`;
  // Sent back as text: the driver would turn a timestamptz into a Date and drop the microseconds,
  // and then people put in line in that same millisecond would wait for the next run.
  const [clock] = await sql`SELECT clock_timestamp()::text AS at`;
  const max = opts.max ?? MAX_PER_RUN;
  const until = Date.now() + (opts.ms ?? RUN_MS);
  let inARow = 0;
  for (const d of due) {
    const e = { ...words(d), key: d.key as string };
    if (checkEmail(e, appUrl).some((c) => c.level === "stop")) {
      console.error("campaign email not sendable", { campaign: e.key });
      continue;
    }
    while (out.sent + out.failed < max && Date.now() < until && inARow < MAX_REFUSALS) {
      const [p] = await sql`SELECT * FROM lb_email_claim(${d.id as string}, ${clock!.at as string}::text::timestamptz)`;
      if (!p) break;
      const status = await deliver(mailer, campaignMail(e, { memberId: p.member_id, email: p.email, name: p.name, variant: p.variant }, appUrl), e.key);
      if (status !== "unclear") await sql`SELECT lb_email_mark(${e.key}, ${p.member_id as string}, ${status})`;
      if (status === "sent") out.sent += 1;
      else if (status !== "queued") out.failed += 1;
      inARow = status === "sent" ? 0 : inARow + 1;
    }
    if (d.kind === "campaign") await sql`SELECT lb_email_finish(${d.id as string})`;
    if (inARow >= MAX_REFUSALS) {
      out.stoppedEarly = true;
      break;
    }
  }
  return out;
}

async function deliver(mailer: Mailer, mail: Mail, campaign: string): Promise<"sent" | "failed" | "queued" | "unclear"> {
  try {
    return (await mailer.send(mail)) === "sent" ? "sent" : "failed";
  } catch (err) {
    const message = (err as Error).message ?? "";
    console.error("campaign send failed", { campaign, error: message });
    const code = Number(/^SendGrid (\d+)/.exec(message)?.[1] ?? 0);
    // A dropped connection may have gone out, so it stays claimed and is never sent again.
    if (!code) return "unclear";
    // The service, not this address: back in line without using up a try.
    return code === 401 || code === 403 || code === 429 || code >= 500 ? "queued" : "failed";
  }
}

// ---------- What happened after ----------

export async function recordOpen(sql: Sql, token: string): Promise<void> {
  const t = readTrackToken(token);
  if (t && t.url === null) await sql`SELECT lb_email_event(${t.campaign}, ${t.member}, 'open', NULL)`;
}

/** The address a counted link leads to, or null for a link this server did not make. */
export async function recordClick(sql: Sql, token: string, count = true): Promise<string | null> {
  const t = readTrackToken(token);
  if (!t?.url) return null;
  if (count) {
    try {
      await sql`SELECT lb_email_event(${t.campaign}, ${t.member}, 'click', ${t.url})`;
    } catch (e) {
      // The person still gets where they were going.
      console.error("click not counted", { error: (e as Error).message });
    }
  }
  return t.url;
}

export async function recordMailEvents(sql: Sql, events: readonly MailEvent[]): Promise<void> {
  for (const e of events) await sql`SELECT lb_email_event(${e.campaign}, ${e.member}, ${e.kind}, NULL)`;
}

export interface Results {
  waiting: number;
  sent: number;
  failed: number;
  /** Handed over, but the answer was never heard; not tried again, so no one gets two. */
  unclear: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
}
const NONE: Results = { waiting: 0, sent: 0, failed: 0, unclear: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, unsubscribed: 0 };
const FIELDS = Object.keys(NONE) as (keyof Results)[];

/** Results for every email, by key. */
export async function allResults(a: AdminCtx): Promise<Map<string, Results>> {
  const out = new Map<string, Results>();
  for (const r of await a.sql`SELECT * FROM lb_admin_news_results(${a.adminHash}, ${null})`) {
    const t = out.get(r.campaign as string) ?? { ...NONE };
    for (const f of FIELDS) t[f] += num(r[f]);
    out.set(r.campaign as string, t);
  }
  return out;
}
export const noResults = (): Results => ({ ...NONE });

export interface Report {
  total: Results;
  /** By subject version, when there are two. */
  variants: { variant: "a" | "b"; results: Results }[];
  links: { url: string; people: number; clicks: number }[];
  people: { email: string; status: string; sentAt: Date | null; opens: number; clicks: number; opened: boolean; bounced: boolean; complained: boolean; unsubscribed: boolean }[];
}

export async function emailReport(a: AdminCtx, key: string, limit = 200): Promise<Report> {
  const rows = await a.sql`SELECT * FROM lb_admin_news_results(${a.adminHash}, ${key})`;
  const variants = rows.map((r) => ({ variant: r.variant as "a" | "b", results: Object.fromEntries(FIELDS.map((f) => [f, num(r[f])])) as unknown as Results }));
  const total = { ...NONE };
  for (const v of variants) for (const f of FIELDS) total[f] += v.results[f];
  const links = await a.sql`SELECT * FROM lb_admin_news_links(${a.adminHash}, ${key})`;
  const people = await a.sql`SELECT * FROM lb_admin_news_recipients(${a.adminHash}, ${key}, ${limit})`;
  return {
    total,
    variants,
    links: links.map((l) => ({ url: l.url, people: num(l.people), clicks: num(l.clicks) })),
    people: people.map((p) => ({ email: p.email, status: p.status, sentAt: date(p.sent_at), opens: num(p.opens), clicks: num(p.clicks), opened: p.opened, bounced: p.bounced, complained: p.complained, unsubscribed: p.unsubscribed })),
  };
}

/** A new draft of a sent email for the people who got it and have not opened it. */
export async function draftForUnopened(a: AdminCtx, id: string): Promise<string> {
  const e = await getEmail(a, id);
  if (e.kind !== "campaign" || e.status !== "sent") throw badInput("Wait until this email has finished sending.");
  const segment = await saveSegment(a, null, `Did not open: ${e.name}`.slice(0, 80), { match: "all", rules: [{ field: "got", op: "is", value: e.key }, { field: "opened", op: "not", value: e.key }] });
  const copy = await createEmail(a, { from: id, name: `Second try: ${e.name}` });
  await asAdmin(a, (tx) => tx`UPDATE emails SET segment_id = ${segment} WHERE id = ${copy}`);
  return copy;
}

// ---------- Pictures ----------

const MAX_IMAGE = 2 * 1024 * 1024;
const starts = (b: Uint8Array, ...sig: number[]) => sig.every((x, i) => b[i] === x);

/** Keep a picture for use in emails. The type is read from the bytes, never from the file name. */
export async function saveEmailImage(a: AdminCtx, name: string, bytes: Uint8Array): Promise<string> {
  const mime = starts(bytes, 0x89, 0x50, 0x4e, 0x47) ? "image/png" : starts(bytes, 0xff, 0xd8, 0xff) ? "image/jpeg" : starts(bytes, 0x47, 0x49, 0x46, 0x38) ? "image/gif" : null;
  if (!mime) throw badInput("Use a PNG, JPG or GIF picture.");
  if (bytes.length > MAX_IMAGE) throw badInput("Use a picture of 2 MB or less.");
  const [r] = await asAdmin(a, (tx) => tx`INSERT INTO email_images (name, mime, bytes) VALUES (${oneLine(name, 120) || "picture"}, ${mime}, ${Buffer.from(bytes)}) RETURNING id`);
  await adminLog(a, "admin.email_image", { type: "image", id: r!.id as string });
  return `/api/e/i/${r!.id as string}`;
}

export async function emailImage(sql: Sql, id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  if (!UUID_RE.test(id)) return null;
  const [r] = await sql`SELECT * FROM lb_email_image(${id})`;
  return r ? { mime: r.mime as string, bytes: r.bytes as Uint8Array } : null;
}
