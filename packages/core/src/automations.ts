import { adminLog, type AdminCtx } from "./admin.js";
import { UUID_RE, asAdmin, cleanIds } from "./audience.js";
import { allResults, createEmail, emailRow, type Email } from "./campaigns.js";
import { checkEmail, oneLine, type Block } from "./email-blocks.js";
import { badInput, notFound } from "./errors.js";
import type { Mailer } from "@livingbudget/connectors";

// Automations: a short series of emails that starts by itself when a person does something.
// Each is off until an admin turns it on, and then takes in only people who set it off from
// that time on. The scheduler sends what is due (runDueEmails).

export type Trigger = "account" | "subscribed" | "tag" | "quiet";
export const TRIGGERS: Record<Trigger, string> = {
  account: "Someone opens an account and confirms their email",
  subscribed: "Someone joins the news list on the website",
  tag: "Someone gets a tag",
  quiet: "Someone with an account has not come back for a while",
};

export interface Automation {
  id: string;
  name: string;
  trigger: Trigger;
  triggerValue: string | null;
  segmentId: string | null;
  isOn: boolean;
  activatedAt: Date | null;
  archivedAt: Date | null;
  steps: Email[];
}

/** The trigger in words: "Someone gets the tag beta". */
export const triggerText = (a: Pick<Automation, "trigger" | "triggerValue">) =>
  a.trigger === "tag" ? `Someone gets the tag "${a.triggerValue}"` : a.trigger === "quiet" ? `Someone with an account has not come back for ${a.triggerValue} days` : TRIGGERS[a.trigger];

export async function automations(a: AdminCtx, archived = false): Promise<Automation[]> {
  return asAdmin(a, async (tx) => {
    const rows = await tx`SELECT * FROM email_automations WHERE (archived_at IS NOT NULL) = ${archived} ORDER BY is_on DESC, lower(name), id`;
    const steps = (await tx`SELECT * FROM emails WHERE automation_id = ANY (${rows.map((r) => r.id as string)}) ORDER BY position`).map(emailRow);
    return rows.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      trigger: r.trigger as Trigger,
      triggerValue: (r.trigger_value as string) ?? null,
      segmentId: (r.segment_id as string) ?? null,
      isOn: r.is_on as boolean,
      activatedAt: r.activated_at ? new Date(r.activated_at as string) : null,
      archivedAt: r.archived_at ? new Date(r.archived_at as string) : null,
      steps: steps.filter((s) => s.automationId === r.id),
    }));
  });
}

export async function automation(a: AdminCtx, id: string): Promise<Automation> {
  const hit = [...(await automations(a)), ...(await automations(a, true))].find((x) => x.id === id);
  if (!hit) throw notFound("That automation");
  return hit;
}

function cleanTrigger(raw: Record<string, unknown>): { trigger: Trigger; value: string | null } {
  const trigger = String(raw.trigger) as Trigger;
  if (!Object.hasOwn(TRIGGERS, trigger)) throw badInput("Pick what starts it.");
  const value = trigger === "tag" ? oneLine(raw.tag, 41) : trigger === "quiet" ? oneLine(raw.days, 4) : null;
  if (trigger === "tag" && (!value || value.length > 40)) throw badInput("Type the tag that starts it.");
  if (trigger === "quiet" && !/^[1-9]\d{0,2}$/.test(value ?? "")) throw badInput("Type a number of days, 1 to 999.");
  return { trigger, value };
}

/** Add or change an automation. What starts it can be changed only while it is off. */
export async function saveAutomation(a: AdminCtx, id: string | null, raw: Record<string, unknown>): Promise<string> {
  const { trigger, value } = cleanTrigger(raw);
  const name = oneLine(raw.name, 80);
  if (!name) throw badInput("Name the automation.");
  const segment = typeof raw.segmentId === "string" && UUID_RE.test(raw.segmentId) ? raw.segmentId : null;
  const [r] = await asAdmin(a, (tx) =>
    id && UUID_RE.test(id)
      ? tx`UPDATE email_automations SET name = ${name}, trigger = ${trigger}, trigger_value = ${value}, segment_id = ${segment} WHERE id = ${id} AND NOT is_on AND archived_at IS NULL RETURNING id`
      : tx`INSERT INTO email_automations (name, trigger, trigger_value, segment_id) VALUES (${name}, ${trigger}, ${value}, ${segment}) RETURNING id`,
  );
  if (!r) throw badInput("Turn the automation off before you change it.");
  await adminLog(a, "admin.automation_save", { type: "automation", id: r.id as string });
  return r.id as string;
}

/** Turn it on, from now on, or off. Turning it off takes anyone waiting out of line. */
export async function switchAutomation(a: AdminCtx, mailer: Mailer, id: string, on: boolean, appUrl: string): Promise<void> {
  const w = await automation(a, id);
  if (on) {
    if (!mailer.live || (process.env.LB_SEAL_KEY ?? "").trim().length < 32) throw badInput("Email or unsubscribe links are not set up on this server, so it stays off.");
    if (!w.steps.length) throw badInput("Add an email first.");
  }
  await asAdmin(a, async (tx) => {
    const [locked] = await tx`SELECT is_on FROM email_automations WHERE id = ${id} FOR UPDATE`;
    if (!locked || locked.is_on === on) return;
    // Read again under the lock, so what is checked is what will be sent.
    const steps = (await tx`SELECT * FROM emails WHERE automation_id = ${id} ORDER BY position`).map(emailRow);
    for (const [i, s] of on ? steps.entries() : []) {
      const stop = checkEmail(s, appUrl).find((c) => c.level === "stop");
      if (stop) throw badInput(`Email ${i + 1} is not ready. ${stop.message}`);
    }
    await tx`UPDATE email_automations SET is_on = ${on}, activated_at = CASE WHEN ${on} THEN now() ELSE activated_at END, archived_at = NULL WHERE id = ${id}`;
  });
  if (!on) await a.sql`SELECT lb_admin_news_clear_line(${a.adminHash}, ${w.steps.map((s) => s.key)})`;
  await adminLog(a, on ? "admin.automation_on" : "admin.automation_off", { type: "automation", id });
}

/** Archive or bring back automations. One that is on is left alone. */
export async function archiveAutomations(a: AdminCtx, ids: readonly unknown[], archived: boolean): Promise<string[]> {
  const rows = await asAdmin(a, (tx) => tx`UPDATE email_automations SET archived_at = ${archived ? new Date() : null} WHERE id = ANY (${cleanIds(ids)}) AND NOT is_on AND (archived_at IS NULL) = ${archived} RETURNING id`);
  return rows.map((r) => r.id as string);
}

/** Delete automations for good. One that is on, or has sent anything, is kept. */
export async function deleteAutomations(a: AdminCtx, ids: readonly unknown[]): Promise<number> {
  const sentKeys = [...(await allResults(a)).keys()];
  const rows = await asAdmin(
    a,
    (tx) => tx`DELETE FROM email_automations w WHERE w.id = ANY (${cleanIds(ids)}) AND NOT w.is_on
      AND NOT EXISTS (SELECT 1 FROM emails e WHERE e.automation_id = w.id AND e.key = ANY (${sentKeys})) RETURNING w.id`,
  );
  if (rows.length) await adminLog(a, "admin.automation_delete", null, { count: rows.length });
  return rows.length;
}

const t = (text: string): Block => ({ t: "text", text });
const SIGN = t("Questions? Reply to this email.\n\nLiving Budget. Built for Life.");

/** Ready-made series. Each is added turned off, for the admin to read and change first. */
export const AUTOMATION_STARTERS: { id: string; name: string; about: string; trigger: Trigger; value: string | null; emails: { name: string; days: number; subject: string; preview: string; blocks: Block[] }[] }[] = [
  {
    id: "welcome",
    name: "Welcome new accounts",
    about: "Three emails over a week, for people who just opened an account.",
    trigger: "account",
    value: null,
    emails: [
      {
        name: "Set up your budget",
        days: 1,
        subject: "Your first budget, one step at a time",
        preview: "Rough numbers are fine to start.",
        blocks: [
          t("Hi {first name},"),
          t("Thanks for opening a Living Budget account. The first step is a plan you can live with. Rough numbers are fine."),
          { t: "list", ordered: true, items: ["Put in what comes in each month.", "Add the bills that do not change, such as rent, and lock them.", "Take your best guess at the rest."] },
          { t: "button", label: "Set up my budget", url: "/app" },
          SIGN,
        ],
      },
      {
        name: "Bring in real spending",
        days: 2,
        subject: "See your plan next to what you really spent",
        preview: "Import a file from your bank or card website.",
        blocks: [
          t("Hi {first name},"),
          t("A plan is a guess until it meets real life. Download a file of your spending from your bank or card website, then import it."),
          t("Then run a checkup. It compares your plan with what you spent and shows the math. You accept each change, type your own number, or decline."),
          { t: "button", label: "Run a checkup", url: "/app" },
          SIGN,
        ],
      },
      {
        name: "You decide",
        days: 4,
        subject: "Your budget changes only when you say so",
        preview: "Every version is kept, with its date.",
        blocks: [
          t("Hi {first name},"),
          t("Living Budget never changes your plan by itself. It suggests, and you decide. Each time you accept a change, the old version is kept with its date, so you can always look back."),
          { t: "button", label: "Open my budget", url: "/app" },
          SIGN,
        ],
      },
    ],
  },
  {
    id: "news",
    name: "Welcome news list",
    about: "One email for people who join the news list on the website.",
    trigger: "subscribed",
    value: null,
    emails: [
      {
        name: "Thanks for joining",
        days: 0,
        subject: "Thanks for joining the Living Budget list",
        preview: "Start with a free Budget Checkup.",
        blocks: [
          t("Hi {first name},"),
          t("Thanks for joining. We write now and then, when there is something useful to say."),
          t("Want a quick look at your own numbers? The free Budget Checkup shows the gap in each category."),
          { t: "button", label: "Run a Budget Checkup", url: "/tools/budget-checkup" },
          SIGN,
        ],
      },
    ],
  },
  {
    id: "quiet",
    name: "Bring people back",
    about: "One email for people who have not come back in 30 days.",
    trigger: "quiet",
    value: "30",
    emails: [
      {
        name: "Pick up where you left off",
        days: 0,
        subject: "Your budget is right where you left it",
        preview: "Ten minutes is enough to catch up.",
        blocks: [
          t("Hi {first name},"),
          t("It has been a while. Nothing is lost, and there is nothing to make up for. Bring in your latest spending, run a checkup, and decide what to change."),
          { t: "button", label: "Open my budget", url: "/app" },
          SIGN,
        ],
      },
    ],
  },
];

/** Add a ready-made series, turned off. */
export async function addAutomationStarter(a: AdminCtx, starterId: string): Promise<string> {
  const s = AUTOMATION_STARTERS.find((x) => x.id === starterId);
  if (!s) throw notFound("That automation");
  const id = await saveAutomation(a, null, { name: s.name, trigger: s.trigger, tag: s.value, days: s.value });
  for (const m of s.emails) {
    const step = await createEmail(a, { from: "letter", kind: "step", name: m.name, automationId: id });
    await asAdmin(a, (tx) => tx`UPDATE emails SET subject = ${m.subject}, preview = ${m.preview}, blocks = ${tx.json(m.blocks as never)}, delay_days = ${m.days} WHERE id = ${step}`);
  }
  return id;
}
