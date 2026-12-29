import { timingSafeEqual } from "node:crypto";
import { alertTick, bankSyncTick, billReminderTick, notifyCheckupReady, recordCronRun, runDueEmails, scheduledTick, syncIncome } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { appUrl, bankDeps, mailer, stripe } from "@/lib/services";

// Not rate limited: the host cron authenticates with CRON_SECRET. The request limiter
// must never block this path (see RATE_LIMIT_EXEMPT_PREFIXES).
// Called by the host's cron (every 15 minutes is plenty) with CRON_SECRET. Each budget runs
// at most once per period, so an extra call does nothing. Bank links not synced in six hours
// are synced too (Plaid's webhooks cover the rest).
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Not found", { status: 404 });
  const startedAt = new Date();
  try {
    const deps = bankDeps();
    const banks = deps ? await bankSyncTick(sql(), deps) : null;
    const m = mailer();
    // Owners and editors hear when a scheduled checkup has something to decide.
    const result = await scheduledTick(sql(), new Date(), m.live ? async ({ tenantId, budgetId }) => void (await notifyCheckupReady(sql(), m, tenantId, budgetId, appUrl())) : undefined);
    // Spending and bank alerts, only while email is on (each alert is noted once when sent).
    const alerts = m.live ? await alertTick(sql(), m, appUrl()) : null;
    // Bill reminders, 3 days ahead, once per bill and due date.
    const bills = m.live ? await billReminderTick(sql(), m, appUrl()) : null;
    // Campaign emails whose time has come, and automations that are on.
    const news = await runDueEmails(sql(), m, appUrl());
    // New payments for the admin income dials. A failure shows on the admin Overview, and never stops the rest.
    const st = stripe();
    const income = st ? await syncIncome(sql(), st).catch((e: Error) => (console.error("income sync failed", { error: e.message }), { read: 0 })) : null;
    const body = {
      ...result,
      ...(banks ? { banksSynced: banks.synced, banksFailed: banks.failed } : {}),
      ...(alerts ? { alerts: alerts.alerts, alertEmails: alerts.emails, bankAlerts: alerts.bankAlerts, alertsFailed: alerts.failed } : {}),
      ...(bills ? { billReminders: bills.reminders, billEmails: bills.emails, billsFailed: bills.failed } : {}),
      ...(m.live ? { newsSent: news.sent, newsFailed: news.failed } : {}),
      ...(income ? { incomeRead: income.read } : {}),
    };
    // Each run is noted for the admin health page.
    await recordCronRun(sql(), { job: "checkups", startedAt, finishedAt: new Date(), outcome: result.failed || banks?.failed || alerts?.failed || bills?.failed || news.stoppedEarly ? "failed" : "ok", counts: { ...body } });
    return Response.json(body);
  } catch (e) {
    await recordCronRun(sql(), { job: "checkups", startedAt, finishedAt: new Date(), outcome: "failed", error: (e as Error).message ?? "error" });
    throw e;
  }
}
