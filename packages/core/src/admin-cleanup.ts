import { asUser } from "@livingbudget/db";
import { closeOwnedTenant, DELETE_PHRASE, type CloseDeps } from "./account.js";
import { adminEmails, adminLog, workspaceRow, type AdminCtx, type AdminLogEntry, type AdminUserRow, type AdminWorkspaceRow } from "./admin.js";
import { audience, deleteContacts, deleteSegments, segments } from "./audience.js";
import { archiveAutomations, automations, deleteAutomations } from "./automations.js";
import { allResults, archiveEmails, deleteEmails, listEmails } from "./campaigns.js";
import { badInput, LbError } from "./errors.js";

// Clean-up for the admin lists (migration 0029): find, sort, archive, restore and delete, the
// same way on each. Archive only tidies the admin lists. Delete is for test and unused
// records: anything with billing history (unless its email looks like a test), shared with other people, or belonging to an admin
// is refused. The admin log can be searched, never changed.

export const ADMIN_PAGE_SIZE = 50;

/** One page of an admin list. Unknown filters and sorts fall back to the default list. */
export interface AdminListQuery {
  search?: string | null;
  show?: string;
  sort?: string;
  desc?: boolean;
  /** From 1. */
  page?: number;
  limit?: number;
}
export interface AdminList<T> {
  rows: T[];
  total: number;
}

const args = (q: AdminListQuery) => {
  const limit = q.limit ?? ADMIN_PAGE_SIZE;
  return { search: (q.search ?? "").trim().slice(0, 120), show: q.show ?? "", sort: q.sort ?? "", desc: q.desc ?? true, limit, offset: (Math.max(1, q.page ?? 1) - 1) * limit };
};
const listOf = <T>(rows: readonly Record<string, unknown>[], map: (r: any) => T): AdminList<T> => ({ rows: rows.map(map), total: Number(rows[0]?.total ?? 0) });
const date = (v: unknown) => (v ? new Date(v as string) : null);

export interface AdminPersonRow extends AdminUserRow {
  emailConfirmedAt: Date | null;
  archived: boolean;
}

export async function adminPeople(a: AdminCtx, query: AdminListQuery = {}): Promise<AdminList<AdminPersonRow>> {
  const q = args(query);
  const rows = await a.sql`SELECT * FROM lb_admin_people(${a.adminHash}, ${q.search}, ${q.show}, ${q.sort}, ${q.desc}, ${q.limit}, ${q.offset})`;
  return listOf(rows, (r) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    createdAt: new Date(r.created_at),
    emailConfirmedAt: date(r.email_confirmed_at),
    lastSignIn: date(r.last_sign_in),
    workspaces: Number(r.workspaces),
    archived: r.archived,
  }));
}

export async function adminWorkspaceList(a: AdminCtx, query: AdminListQuery = {}): Promise<AdminList<AdminWorkspaceRow & { archived: boolean }>> {
  const q = args(query);
  const rows = await a.sql`SELECT * FROM lb_admin_workspaces(${a.adminHash}, ${q.search}, ${q.show}, ${q.sort}, ${q.desc}, ${q.limit}, ${q.offset})`;
  return listOf(rows, (r) => ({ ...workspaceRow(r), archived: r.archived }));
}

export interface AdminHealthEntry {
  id: string;
  kind: "cron" | "mail";
  at: Date;
  seconds: number | null;
  ok: boolean;
  counts: Record<string, number>;
  error: string | null;
  archived: boolean;
}

export async function adminHealthLog(a: AdminCtx, query: AdminListQuery = {}): Promise<AdminList<AdminHealthEntry>> {
  const q = args(query);
  const rows = await a.sql`SELECT * FROM lb_admin_health_log(${a.adminHash}, ${q.search}, ${q.show}, ${q.desc}, ${q.limit}, ${q.offset})`;
  return listOf(rows, (r) => ({ id: r.id, kind: r.kind, at: new Date(r.at), seconds: r.seconds, ok: r.ok, counts: r.counts ?? {}, error: r.error ?? null, archived: r.archived }));
}

export async function adminAuditList(a: AdminCtx, query: AdminListQuery = {}): Promise<AdminList<AdminLogEntry>> {
  const q = args(query);
  const rows = await a.sql`SELECT * FROM lb_admin_audit_list(${a.adminHash}, ${q.search}, ${q.show}, ${q.desc}, ${q.limit}, ${q.offset})`;
  return listOf(rows, (r) => ({ at: new Date(r.at), adminEmail: r.admin_email, action: r.action, targetType: r.target_type ?? null, targetId: r.target_id ?? null, detail: r.detail ?? null }));
}

export type AdminArchiveKind = "people" | "workspaces" | "health" | "campaigns" | "templates" | "automations";
/** Email things (migration 0030): deleting one touches only the admin's own email tables. */
export type EmailDeleteKind = "campaigns" | "templates" | "automations" | "segments" | "audience";
export type AdminDeleteKind = "people" | "workspaces" | EmailDeleteKind;
const EMAIL_KINDS: readonly string[] = ["campaigns", "templates", "automations", "segments", "audience"] satisfies EmailDeleteKind[];
const isEmailKind = (k: string): k is EmailDeleteKind => EMAIL_KINDS.includes(k);

const TARGET = { people: "user", workspaces: "tenant", health: "health_log", campaigns: "email", templates: "email", automations: "automation" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOG_ID = /^(cron|mail):\d{1,18}$/;

/** The ids of one kind among what a form sent, once each and at most one page of them. */
export function cleanUpIds(kind: AdminArchiveKind | AdminDeleteKind, ids: readonly string[]): string[] {
  return [...new Set(ids)].filter((id) => (kind === "health" ? LOG_ID : UUID).test(id)).slice(0, ADMIN_PAGE_SIZE);
}

/** Archive or restore rows of one admin list. Returns the ids that changed. */
export async function adminArchive(a: AdminCtx, kind: AdminArchiveKind, ids: readonly string[], on: boolean): Promise<string[]> {
  const kept = cleanUpIds(kind, ids);
  if (!kept.length) return [];
  const done =
    kind === "campaigns" || kind === "templates"
      ? await archiveEmails(a, kept, on)
      : kind === "automations"
        ? await archiveAutomations(a, kept, on)
        : (await a.sql`SELECT * FROM lb_admin_archive(${a.adminHash}, ${kind}, ${kept}, ${on}) AS id`).map((r) => r.id as string);
  for (const id of done) await adminLog(a, on ? "admin.archive" : "admin.restore", { type: TARGET[kind], id });
  return done;
}

export type DeleteBlock = "gone" | "self" | "admin" | "billing" | "shared" | "no_owner" | "sent" | "busy" | "in_use" | "account";

export interface AdminDeleteItem {
  id: string;
  label: string;
  ownerId: string | null;
  ownerEmail: string | null;
  /** Budgets that go with it (for a workspace, itself). */
  workspaces: number;
  banks: number;
  /** Plans that deleting it cancels at Stripe. Only a signup that looks like a test gets this far with one. */
  plans: number;
  blocked: DeleteBlock | null;
}

/** What deleting these would do. Items with a blocked reason are never deleted. */
export async function adminDeleteCheck(a: AdminCtx, kind: AdminDeleteKind, ids: readonly string[], env: Record<string, string | undefined> = process.env): Promise<AdminDeleteItem[]> {
  const kept = cleanUpIds(kind, ids);
  if (!kept.length) return [];
  if (isEmailKind(kind)) return emailDeleteCheck(a, kind, kept);
  const admins = adminEmails(env);
  const rows = await a.sql`SELECT * FROM lb_admin_delete_check(${a.adminHash}, ${kind}, ${kept}::uuid[])`;
  return rows.map((r) => ({
    id: r.id,
    label: r.label ?? "Already deleted",
    ownerId: r.owner_id ?? null,
    ownerEmail: r.owner_email ?? null,
    workspaces: Number(r.workspaces),
    banks: Number(r.banks),
    plans: Number(r.plans),
    blocked: r.blocked ?? (kind === "people" && admins.has(String(r.label).toLowerCase()) ? "admin" : null),
  }));
}

/** Drafts, templates, segments and contacts may go. A record of what was sent, and anything in use, stays. */
async function emailDeleteCheck(a: AdminCtx, kind: EmailDeleteKind, ids: string[]): Promise<AdminDeleteItem[]> {
  const found = new Map<string, { label: string; blocked: DeleteBlock | null }>();
  if (kind === "campaigns" || kind === "templates") {
    const q = { kind: kind === "campaigns" ? ("campaign" as const) : ("template" as const) };
    const sent = await allResults(a);
    for (const e of [...(await listEmails(a, q)), ...(await listEmails(a, { ...q, archived: true }))])
      found.set(e.id, { label: e.name, blocked: e.status === "scheduled" || e.status === "sending" ? "busy" : e.status !== "draft" || sent.has(e.key) ? "sent" : null });
  } else if (kind === "automations") {
    const sent = await allResults(a);
    for (const w of [...(await automations(a)), ...(await automations(a, true))]) found.set(w.id, { label: w.name, blocked: w.isOn ? "busy" : w.steps.some((s) => sent.has(s.key)) ? "sent" : null });
  } else if (kind === "segments") {
    for (const s of await segments(a)) found.set(s.id, { label: s.name, blocked: s.inUse ? "in_use" : null });
  } else {
    for (const p of (await audience(a, { limit: 50_000 })).people) found.set(p.id, { label: p.email, blocked: p.kind === "account" ? "account" : null });
  }
  return ids.map((id) => {
    const hit = found.get(id);
    return { id, label: hit?.label ?? "Already deleted", ownerId: null, ownerEmail: null, workspaces: 0, banks: 0, plans: 0, blocked: hit ? hit.blocked : "gone" };
  });
}

/**
 * Delete people (with the budgets they own) or workspaces, for good. Each one is checked again
 * right before it goes. One that fails is left as it was and the rest go on. No email is sent.
 */
export async function adminDelete(
  a: AdminCtx,
  kind: AdminDeleteKind,
  ids: readonly string[],
  confirm: string,
  deps: CloseDeps,
  env: Record<string, string | undefined> = process.env,
): Promise<{ deleted: number; skipped: number; failed: number }> {
  if (confirm.trim() !== DELETE_PHRASE) throw badInput(`Type ${DELETE_PHRASE} to confirm. Nothing was deleted.`);
  const out = { deleted: 0, skipped: 0, failed: 0 };
  if (isEmailKind(kind)) {
    const kept = cleanUpIds(kind, ids);
    out.deleted =
      kind === "automations"
        ? await deleteAutomations(a, kept)
        : kind === "segments"
          ? (await deleteSegments(a, kept)).deleted
          : kind === "audience"
            ? (await deleteContacts(a, kept)).deleted
            : await deleteEmails(a, kept);
    return { ...out, skipped: kept.length - out.deleted };
  }
  for (const id of cleanUpIds(kind, ids)) {
    const [item] = await adminDeleteCheck(a, kind, [id], env);
    if (!item || item.blocked || !item.ownerId) {
      out.skipped++;
      continue;
    }
    const userId = item.ownerId;
    // Logged before anything goes, so a delete is on record even if it stops half way.
    await adminLog(a, "admin.delete", { type: TARGET[kind], id }, { workspaces: item.workspaces, plans: item.plans });
    try {
      if (kind === "workspaces") await closeOwnedTenant(a.sql, { userId, tenantId: id }, deps, "admin_deleted");
      else {
        const owned = await asUser(a.sql, userId, (tx) => tx`SELECT tenant_id FROM user_tenant_memberships WHERE user_id = ${userId} AND role = 'owner' AND active`);
        for (const t of owned) await closeOwnedTenant(a.sql, { userId, tenantId: t.tenant_id as string }, deps, "admin_deleted");
        await asUser(a.sql, userId, (tx) => tx`SELECT lb_user_scrub()`);
      }
      out.deleted++;
    } catch (e) {
      out.failed++;
      if (!(e instanceof LbError)) console.error("admin delete failed", { kind, id, error: (e as Error).message });
      await adminLog(a, "admin.delete.failed", { type: TARGET[kind], id });
    }
  }
  return out;
}
