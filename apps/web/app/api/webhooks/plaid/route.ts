import { verifyPlaidWebhook } from "@livingbudget/connectors";
import { handlePlaidWebhook, type PlaidWebhook } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { bankDeps } from "@/lib/services";

// Not rate limited: Plaid retries signed deliveries. The request limiter must never
// block this path (see RATE_LIMIT_EXEMPT_PREFIXES).
// Plaid's webhook. Each call is verified against Plaid's signing key before anything runs;
// anything unverified is answered as not found.

const keys = new Map<string, { at: number; key: Awaited<ReturnType<NonNullable<ReturnType<typeof bankDeps>>["plaid"]["verificationKey"]>> }>();

export async function POST(req: Request) {
  const deps = bankDeps();
  if (!deps) return new Response("Not found", { status: 404 });
  const body = await req.text();
  if (body.length > 64 * 1024) return new Response("Too large", { status: 413 });
  const ok = await verifyPlaidWebhook(body, req.headers.get("plaid-verification"), async (kid) => {
    const hit = keys.get(kid);
    if (hit && Date.now() - hit.at < 3600_000) return hit.key;
    try {
      const key = await deps.plaid.verificationKey(kid);
      keys.set(kid, { at: Date.now(), key });
      return key;
    } catch {
      return null;
    }
  });
  if (!ok) return new Response("Not found", { status: 404 });
  let w: PlaidWebhook;
  try {
    w = JSON.parse(body) as PlaidWebhook;
  } catch {
    return new Response("Bad body", { status: 400 });
  }
  try {
    const outcome = await handlePlaidWebhook(sql(), deps, w);
    return Response.json({ outcome });
  } catch (e) {
    console.error("plaid webhook failed", { type: w.webhook_type, code: w.webhook_code, error: (e as Error).message });
    return new Response("Try again", { status: 500 });
  }
}
