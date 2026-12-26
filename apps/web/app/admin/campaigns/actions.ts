"use server";

import { redirect } from "next/navigation";
import { readDelimited, readXlsx } from "@livingbudget/ingest";
import {
  LbError,
  addAutomationStarter,
  createEmail,
  deleteEmails,
  draftForUnopened,
  getEmail,
  importPeople,
  isEmailMove,
  moveEmail,
  runDueEmails,
  saveAutomation,
  saveEmail,
  saveSegment,
  scheduleEmail,
  sendCampaignTest,
  switchAutomation,
  tagPeople,
  unsubscribePeople,
  untagPeople,
  type AdminCtx,
  type AdminArchiveKind,
  type AdminDeleteKind,
} from "@livingbudget/core";
import { adminCtx, when } from "@/lib/admin";
import { listHref, stateFromBack } from "@/lib/admin-list";
import { fromCentralInput } from "@/lib/central-time";
import { appUrl, mailer } from "@/lib/services";
import { cleanUpAction } from "../clean-up-actions";

const BASE = "/admin/campaigns";
const say = (path: string, key: "error" | "note", message: string) => `${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({ [key]: message })}`;
const people = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;
const emailPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

/** Run an admin action and go where it says. A refusal comes back to the page as plain words. */
async function act(back: string, work: (a: AdminCtx) => Promise<string>): Promise<never> {
  const a = await adminCtx();
  let to: string;
  try {
    to = await work(a);
  } catch (e) {
    if (!(e instanceof LbError)) console.error("campaign action failed", { error: (e as Error).message });
    to = say(back, "error", e instanceof LbError ? e.message : "That did not work. Look at this page again before you retry.");
  }
  redirect(to);
}

const payload = (f: FormData): Record<string, unknown> => {
  try {
    return JSON.parse(String(f.get("payload") ?? "")) as Record<string, unknown>;
  } catch {
    throw new LbError("BAD_INPUT", "The page did not finish loading. Reload it and try again.");
  }
};

/** The editor saves by itself a moment after typing stops. */
export async function autosaveAction(id: string, raw: Record<string, unknown>): Promise<{ error: string | null }> {
  const a = await adminCtx();
  try {
    await saveEmail(a, id, raw, appUrl());
    return { error: null };
  } catch (e) {
    if (!(e instanceof LbError)) console.error("autosave failed", { error: (e as Error).message });
    return { error: e instanceof LbError ? e.message : "Not saved. Check your connection." };
  }
}

/** Every editor button saves first, then does its own thing. */
export async function editorAction(id: string, f: FormData) {
  await act(emailPath(id), async (a) => {
    await saveEmail(a, id, payload(f), appUrl());
    const what = String(f.get("do") ?? "");
    if (what === "review") return `${emailPath(id)}/send`;
    if (what === "test") return sendTest(a, id);
    if (what === "template") {
      const t = await createEmail(a, { from: id, kind: "template" });
      return say(emailPath(t), "note", "Saved as a template. This is the template; the email you came from is still in Emails.");
    }
    return say(emailPath(id), "note", "Saved.");
  });
}

async function sendTest(a: AdminCtx, id: string): Promise<string> {
  const back = emailPath(id);
  let ok: boolean;
  try {
    ok = await sendCampaignTest(a, mailer(), id, a.email ?? "", appUrl());
  } catch (e) {
    if (e instanceof LbError) throw e;
    return say(back, "error", "The test did not go out. See System health.");
  }
  return ok ? say(back, "note", `Test sent to ${a.email}.`) : say(back, "error", "Email is not set up on this server, so nothing was sent.");
}

export async function newEmailAction(from: string, kind: "campaign" | "template" | "step" = "campaign", automationId?: string) {
  await act(automationId ? `${BASE}/automations/${automationId}` : `${BASE}/new`, async (a) => emailPath(await createEmail(a, { from, kind, automationId })));
}

export async function removeStepAction(automationId: string, id: string) {
  const back = `${BASE}/automations/${automationId}`;
  await act(back, async (a) =>
    (await deleteEmails(a, [id])) ? say(back, "note", "Email removed.") : say(back, "error", "That email was kept: the automation is on, or it has already gone out to someone."),
  );
}

export async function sendNowAction(id: string) {
  await act(`${emailPath(id)}/send`, async (a) => {
    await scheduleEmail(a, mailer(), id, null, appUrl());
    // From here it is on its way: the scheduler finishes whatever this does not.
    try {
      await runDueEmails(a.sql, mailer(), appUrl(), { ms: 25_000 });
    } catch (e) {
      console.error("send now stopped", { error: (e as Error).message });
    }
    return say(emailPath(id), "note", (await getEmail(a, id)).status === "sent" ? "Sent." : "On its way. The rest go out by themselves, a batch every 15 minutes.");
  });
}

export async function scheduleAction(id: string, f: FormData) {
  const back = `${emailPath(id)}/send`;
  await act(back, async (a) => {
    const at = fromCentralInput(String(f.get("at") ?? ""));
    if (!at) return say(back, "error", "Pick a date and time.");
    await scheduleEmail(a, mailer(), id, at, appUrl());
    return say(emailPath(id), "note", `Scheduled for ${when(at)}.`);
  });
}

export async function moveEmailAction(id: string, move: string) {
  await act(emailPath(id), async (a) => {
    if (!isEmailMove(move)) return emailPath(id);
    await moveEmail(a, id, move);
    return say(emailPath(id), "note", { unschedule: "Back to a draft. It will not go out.", pause: "Paused.", resume: "Going again, with the next batch.", stop: "Stopped. Nobody else will get it." }[move]);
  });
}

export async function unopenedAction(id: string) {
  await act(emailPath(id), async (a) => say(emailPath(await draftForUnopened(a, id)), "note", "A new draft for the people who have not opened it. Try a new subject."));
}

// ---------- Segments and automations ----------

export async function saveSegmentAction(id: string | null, f: FormData) {
  await act(id ? `${BASE}/segments/${id}` : `${BASE}/segments/new`, async (a) => {
    const p = payload(f);
    return say(`${BASE}/segments/${await saveSegment(a, id, String(p.name ?? ""), p)}`, "note", "Segment saved.");
  });
}

export async function saveAutomationAction(id: string | null, f: FormData) {
  await act(id ? `${BASE}/automations/${id}` : `${BASE}/automations`, async (a) => {
    const saved = await saveAutomation(a, id, Object.fromEntries(f));
    return say(`${BASE}/automations/${saved}`, "note", id ? "Saved." : "Added, turned off. Now write its first email.");
  });
}

export async function starterAutomationAction(starter: string) {
  await act(`${BASE}/automations`, async (a) => say(`${BASE}/automations/${await addAutomationStarter(a, starter)}`, "note", "Added, turned off. Read each email, then turn it on."));
}

export async function switchAutomationAction(id: string, on: boolean) {
  const back = `${BASE}/automations/${id}`;
  await act(back, async (a) => {
    await switchAutomation(a, mailer(), id, on, appUrl());
    return say(back, "note", on ? "On. It takes in people from now on." : "Off. Nothing more goes out from it.");
  });
}

// ---------- Audience ----------

/** The buttons over the audience list: tag, untag, unsubscribe, or delete by way of the review page. */
export async function audienceAction(kind: AdminArchiveKind | AdminDeleteKind, f: FormData) {
  const what = String(f.get("do") ?? "");
  if (what === "delete") return cleanUpAction(kind, f);
  const state = stateFromBack("audience", f.get("back"));
  const back = (key: "note" | "error", m: string) => listHref("audience", state, {}, { [key]: m });
  await act(listHref("audience", state), async (a) => {
    const ids = f.getAll("id");
    if (!ids.length) return back("error", "Tick at least one person first.");
    if (what === "tag") return back("note", `Tag added to ${people(await tagPeople(a, ids, f.get("tag")))}.`);
    if (what === "untag") return back("note", `Tag taken off ${people(await untagPeople(a, ids, f.get("tag")))}.`);
    if (what === "unsubscribe") return back("note", `${people(await unsubscribePeople(a, ids))} unsubscribed from news. Only they can join again.`);
    return back("error", "Pick what to do.");
  });
}

export async function addPeopleAction(f: FormData) {
  const page = `${BASE}/audience`;
  await act(page, async (a) => {
    const file = f.get("file");
    const one = String(f.get("email") ?? "").trim();
    let rows: string[][];
    if (one) rows = [[one, String(f.get("name") ?? "")]];
    else if (file instanceof File && file.size) {
      if (/\.xls$/i.test(file.name)) return say(page, "error", "Save that file as .xlsx or .csv, then try again.");
      rows = /\.xlsx$/i.test(file.name) ? await readXlsx(new Uint8Array(await file.arrayBuffer())) : readDelimited(await file.text());
    } else rows = readDelimited(String(f.get("paste") ?? ""));
    const r = await importPeople(a, rows, { tag: String(f.get("tag") ?? ""), agreed: f.get("agreed") === "on", source: one ? "added" : "import" });
    const parts = [
      `${people(r.added)} added.`,
      r.already ? `${people(r.already)} already on the list.` : "",
      r.blocked ? `${people(r.blocked)} left out because they unsubscribed or their email bounced.` : "",
      r.leads ? `${people(r.leads)} left out because they asked only for a Budget Checkup report. They can join at ${appUrl()}/news.` : "",
      r.bad ? `${r.bad} ${r.bad === 1 ? "row" : "rows"} had no email address.` : "",
    ];
    return say(page, "note", parts.filter(Boolean).join(" "));
  });
}
