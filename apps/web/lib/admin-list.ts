import type { AdminListQuery } from "@livingbudget/core";

// The address of an admin list: search, filter, sort and page, the same names on each list.

export type AdminListKind = "people" | "workspaces" | "health" | "audit" | "campaigns" | "templates" | "automations" | "segments" | "audience";

export interface AdminListSpec {
  path: string;
  /** Filter key and label. The first one is the plain list. */
  filters: [string, string][];
}

export const ADMIN_LISTS: Record<AdminListKind, AdminListSpec> = {
  people: {
    path: "/admin/users",
    filters: [
      ["", "Everyone"],
      ["test", "Looks like a test"],
      ["unconfirmed", "Email not confirmed"],
      ["quiet", "Quiet for 90 days"],
      ["archived", "Archived"],
    ],
  },
  workspaces: {
    path: "/admin/workspaces",
    filters: [
      ["", "All"],
      ["paid", "Paid"],
      ["trial", "On trial"],
      ["past_due", "Past due"],
      ["free", "Free"],
      ["test", "Looks like a test"],
      ["unused", "Never used"],
      ["archived", "Archived"],
    ],
  },
  health: {
    path: "/admin/health",
    filters: [
      ["", "All"],
      ["problems", "Problems"],
      ["cron", "Cron runs"],
      ["mail", "Failed emails"],
      ["archived", "Archived"],
    ],
  },
  campaigns: {
    path: "/admin/campaigns",
    filters: [
      ["", "All"],
      ["draft", "Drafts"],
      ["scheduled", "Scheduled"],
      ["sent", "Sent"],
      ["archived", "Archived"],
    ],
  },
  templates: {
    path: "/admin/campaigns/templates",
    filters: [
      ["", "All"],
      ["archived", "Archived"],
    ],
  },
  automations: {
    path: "/admin/campaigns/automations",
    filters: [
      ["", "All"],
      ["on", "On"],
      ["archived", "Archived"],
    ],
  },
  segments: { path: "/admin/campaigns/segments", filters: [["", "All"]] },
  audience: {
    path: "/admin/campaigns/audience",
    filters: [
      ["", "Everyone"],
      ["subscribed", "Gets news"],
      ["unconfirmed", "Not confirmed"],
      ["unsubscribed", "Unsubscribed"],
      ["bounced", "Bounced or complained"],
    ],
  },
  audit: {
    path: "/admin/audit",
    filters: [
      ["", "Everything"],
      ["actions", "Actions"],
      ["sign_ins", "Sign ins"],
      ["views", "Page views"],
    ],
  },
};

export interface AdminListParams {
  q?: string | string[];
  show?: string | string[];
  sort?: string | string[];
  dir?: string | string[];
  page?: string | string[];
  note?: string | string[];
  error?: string | string[];
  undo?: string | string[];
}

export interface AdminListState {
  q: string;
  show: string;
  sort: string;
  dir: "asc" | "desc";
  page: number;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function listState(kind: AdminListKind, p: AdminListParams): AdminListState {
  const show = one(p.show);
  const page = Number(one(p.page));
  return {
    q: one(p.q).trim().slice(0, 120),
    show: ADMIN_LISTS[kind].filters.some(([k]) => k === show) ? show : "",
    sort: /^[a-z_]{1,30}$/.test(one(p.sort)) ? one(p.sort) : "",
    dir: one(p.dir) === "asc" ? "asc" : "desc",
    page: Number.isInteger(page) && page > 0 && page <= 100_000 ? page : 1,
  };
}

export const listQuery = (s: AdminListState): AdminListQuery => ({ search: s.q, show: s.show, sort: s.sort, desc: s.dir === "desc", page: s.page });

/** What the admin log keeps about looking at a list, or null for the plain list. */
export function listDetail(s: AdminListState): Record<string, string> | null {
  return s.q || s.show ? { search: s.q, show: s.show } : null;
}

export function listHref(kind: AdminListKind, s: AdminListState, change: Partial<AdminListState> = {}, extra: Record<string, string> = {}): string {
  const n = { ...s, ...change };
  const p = new URLSearchParams();
  if (n.q) p.set("q", n.q);
  if (n.show) p.set("show", n.show);
  if (n.sort) p.set("sort", n.sort);
  if (n.dir === "asc") p.set("dir", "asc");
  if (n.page > 1) p.set("page", String(n.page));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const qs = p.toString();
  return ADMIN_LISTS[kind].path + (qs ? `?${qs}` : "");
}

/** The list state from a form's hidden "back" value (a query string of our own making, read as untrusted). */
export const stateFromBack = (kind: AdminListKind, back: unknown): AdminListState =>
  listState(kind, Object.fromEntries(new URLSearchParams(typeof back === "string" ? back.slice(0, 600) : "")) as AdminListParams);

export const backValue = (kind: AdminListKind, s: AdminListState) => listHref(kind, s).split("?")[1] ?? "";
