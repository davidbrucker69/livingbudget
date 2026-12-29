import { campaignEvents, verifySendGridEvents } from "@livingbudget/connectors";
import { recordMailEvents } from "@livingbudget/core";
import { sql } from "@/lib/server";

// Not rate limited: SendGrid retries signed deliveries. The request limiter must never
// block this path (see RATE_LIMIT_EXEMPT_PREFIXES).
// SendGrid's signed event webhook, for deliveries, bounces and spam reports on campaign
// emails. Off until SENDGRID_EVENT_KEY (the webhook's verification key) is set. Anything
// not signed by SendGrid is answered as not found.
export async function POST(req: Request) {
  const key = process.env.SENDGRID_EVENT_KEY;
  if (!key) return new Response("Not found", { status: 404 });
  const body = await req.text();
  if (body.length > 4 * 1024 * 1024) return new Response("Too large", { status: 413 });
  if (!verifySendGridEvents(body, req.headers.get("x-twilio-email-event-webhook-signature"), req.headers.get("x-twilio-email-event-webhook-timestamp"), key)) return new Response("Not found", { status: 404 });
  try {
    await recordMailEvents(sql(), campaignEvents(body));
    return new Response("ok");
  } catch (e) {
    // SendGrid tries again.
    console.error("sendgrid events failed", { error: (e as Error).message });
    return new Response("Try again", { status: 500 });
  }
}
