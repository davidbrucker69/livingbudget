"use server";

import { redirect } from "next/navigation";
import { adminArchive, adminDelete, cleanUpIds, LbError, type AdminArchiveKind, type AdminDeleteKind } from "@livingbudget/core";
import { adminCtx } from "@/lib/admin";
import { backValue, listHref, stateFromBack } from "@/lib/admin-list";
import { bankDeps, stripe } from "@/lib/services";

const NOUN: Record<AdminArchiveKind, [string, string]> = { people: ["person", "people"], workspaces: ["workspace", "workspaces"], health: ["entry", "entries"], campaigns: ["email", "emails"], templates: ["template", "templates"], automations: ["automation", "automations"] };
const DELETE_NOUN: Record<AdminDeleteKind, [string, string]> = { people: NOUN.people, workspaces: NOUN.workspaces, campaigns: NOUN.campaigns, templates: NOUN.templates, automations: NOUN.automations, segments: ["segment", "segments"], audience: ["person", "people"] };
const some = (kind: AdminArchiveKind | AdminDeleteKind, n: number) => `${n} ${{ ...NOUN, ...DELETE_NOUN }[kind][n === 1 ? 0 : 1]}`;
const isDeleteKind = (k: unknown): k is AdminDeleteKind => typeof k === "string" && Object.hasOwn(DELETE_NOUN, k);
const isKind = (k: unknown): k is AdminArchiveKind => typeof k === "string" && Object.hasOwn(NOUN, k);

/**
 * Every archive, restore and delete button on the admin lists. "do" is archive, restore or
 * delete for the ticked rows, or archive:ID and restore:ID for one row's own button. Archive
 * and restore happen at once and can be undone; delete goes to the review page first.
 */
export async function cleanUpAction(kind: AdminArchiveKind | AdminDeleteKind, f: FormData) {
  const ctx = await adminCtx();
  if (!isKind(kind) && !isDeleteKind(kind)) redirect("/admin");
  const state = stateFromBack(kind, f.get("back"));
  const [, verb, rowId] = /^(archive|restore|delete)(?::(.+))?$/.exec(String(f.get("do") ?? "")) ?? [];
  const ids = cleanUpIds(kind, rowId ? [rowId] : f.getAll("id").map(String));
  if (!verb || !ids.length) redirect(listHref(kind, state, {}, { error: "Tick at least one row first." }));
  if (verb === "delete") {
    if (!isDeleteKind(kind)) redirect(listHref(kind, state));
    const p = new URLSearchParams({ kind, back: backValue(kind, state) });
    for (const id of ids) p.append("id", id);
    redirect(`/admin/delete?${p}`);
  }
  if (!isKind(kind)) redirect(listHref(kind, state));
  const on = verb === "archive";
  const done = await adminArchive(ctx, kind, ids, on);
  const left = ids.length - done.length;
  const skipped = left ? ` ${some(kind, left)} left as ${left === 1 ? "it was" : "they were"}${on && kind === "workspaces" ? " (paid, or already archived)" : on && kind === "campaigns" ? " (waiting to go out)" : on && kind === "automations" ? " (turned on)" : ""}.` : "";
  const note = `${some(kind, done.length)} ${on ? "archived" : "restored"}.${skipped}`;
  redirect(listHref(kind, state, {}, done.length ? { note, undo: `${on ? "restore" : "archive"}:${done.join(",")}` } : { note }));
}

/** The delete itself, from the review page, with DELETE typed in. */
export async function adminDeleteAction(kind: AdminDeleteKind, f: FormData) {
  const ctx = await adminCtx();
  if (!isDeleteKind(kind)) redirect("/admin");
  const state = stateFromBack(kind, f.get("back"));
  const ids = cleanUpIds(kind, f.getAll("id").map(String));
  let to: string;
  try {
    const r = await adminDelete(ctx, kind, ids, String(f.get("confirm") ?? ""), { stripe: stripe(), bank: bankDeps() });
    const skipped = r.skipped ? ` ${some(kind, r.skipped)} kept.` : "";
    to = r.failed
      ? listHref(kind, state, {}, { error: `${some(kind, r.deleted)} deleted.${skipped} ${some(kind, r.failed)} could not be deleted just now. Try again in a few minutes.` })
      : listHref(kind, state, {}, { note: `${some(kind, r.deleted)} deleted.${skipped}` });
  } catch (e) {
    if (!(e instanceof LbError)) throw e;
    const p = new URLSearchParams({ kind, back: backValue(kind, state), error: e.message });
    for (const id of ids) p.append("id", id);
    to = `/admin/delete?${p}`;
  }
  redirect(to);
}
