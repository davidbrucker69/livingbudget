import { timingSafeEqual } from "node:crypto";
import { bankSyncTick, notifyCheckupReady, scheduledTick } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { appUrl, bankDeps, mailer } from "@/lib/services";

// Called by the host's cron (every 15 minutes is plenty) with CRON_SECRET. Each budget runs
// at most once per period, so an extra call does nothing. Bank links not synced in six hours
// are synced too (Plaid's webhooks cover the rest).
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Not found", { status: 404 });
  const deps = bankDeps();
  const banks = deps ? await bankSyncTick(sql(), deps) : null;
  const m = mailer();
  // Owners and editors hear when a scheduled checkup has something to decide.
  const result = await scheduledTick(sql(), new Date(), m.live ? async ({ tenantId, budgetId }) => void (await notifyCheckupReady(sql(), m, tenantId, budgetId, appUrl())) : undefined);
  return Response.json(banks ? { ...result, banksSynced: banks.synced, banksFailed: banks.failed } : result);
}
