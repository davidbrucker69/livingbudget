import { LbError, RATE_LIMITS, registerClient } from "@livingbudget/core";
import { clientIp, json, preflight } from "@/lib/assistant";
import { ipLimitKey, overLimit } from "@/lib/rate-limit";
import { sql } from "@/lib/server";

// Dynamic client registration (RFC 7591) for assistants without a Client ID Metadata Document.
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

export async function POST(req: Request) {
  const ip = ipLimitKey(clientIp(req));
  if (ip && (await overLimit(`register:${ip}`, RATE_LIMITS.register.ipMinute, "register", RATE_LIMITS.register.minuteSeconds))) {
    return json({ error: "slow_down", error_description: "Too many registrations. Try again in a minute." }, 429);
  }
  if (ip && (await overLimit(`register-day:${ip}`, RATE_LIMITS.register.ipDay, "register_day", RATE_LIMITS.register.daySeconds))) {
    return json({ error: "slow_down", error_description: "Too many registrations from this address today. Try again tomorrow." }, 429);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_client_metadata", error_description: "Send the registration as JSON." }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: "invalid_client_metadata", error_description: "Send the registration as a JSON object." }, 400);
  try {
    const c = await registerClient(sql(), body as Record<string, unknown>);
    return json(
      {
        client_id: c.clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: c.name,
        client_uri: c.uri ?? undefined,
        redirect_uris: c.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      201,
    );
  } catch (e) {
    if (e instanceof LbError) return json({ error: "invalid_redirect_uri", error_description: e.message }, 400);
    throw e;
  }
}
