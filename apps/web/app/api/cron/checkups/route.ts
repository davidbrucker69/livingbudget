import { timingSafeEqual } from "node:crypto";
import { scheduledTick } from "@livingbudget/core";
import { sql } from "@/lib/server";

// Called by the host's cron (every 15 minutes is plenty) with CRON_SECRET. Each budget runs
// at most once per period, so an extra call does nothing.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const ok = secret.length >= 32 && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return new Response("Not found", { status: 404 });
  const result = await scheduledTick(sql(), new Date());
  return Response.json(result);
}
