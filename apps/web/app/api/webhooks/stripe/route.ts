import { verifyStripeSignature } from "@livingbudget/connectors";
import { handleStripeEvent, notifyCheckoutCompleted, type StripeEvent } from "@livingbudget/core";
import { sql } from "@/lib/server";
import { mailer, stripe } from "@/lib/services";

// Not rate limited: Stripe retries signed deliveries. The request limiter must never
// block this path (see RATE_LIMIT_EXEMPT_PREFIXES). Plan changes stay webhook-only.
// Stripe's webhook, the only way a plan changes. Signed with STRIPE_WEBHOOK_SECRET; anything
// unsigned is answered as not found. A failure answers 500 so Stripe sends it again.
export async function POST(req: Request) {
  const s = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  if (!s || !secret) return new Response("Not found", { status: 404 });
  const body = await req.text();
  if (body.length > 512 * 1024) return new Response("Too large", { status: 413 });
  if (!verifyStripeSignature(body, req.headers.get("stripe-signature"), secret)) return new Response("Not found", { status: 404 });
  let ev: StripeEvent;
  try {
    ev = JSON.parse(body) as StripeEvent;
  } catch {
    return new Response("Bad body", { status: 400 });
  }
  try {
    const outcome = await handleStripeEvent(sql(), s, ev);
    // Best effort emails after a finished checkout; never changes the answer to Stripe.
    await notifyCheckoutCompleted(sql(), mailer(), ev, outcome);
    return Response.json({ outcome });
  } catch (e) {
    console.error("stripe webhook failed", { type: ev.type, error: (e as Error).message });
    return new Response("Try again", { status: 500 });
  }
}
