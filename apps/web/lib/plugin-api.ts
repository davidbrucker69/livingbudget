import "server-only";
import { asSite, LbError, RATE_LIMITS, verifySiteKey, type Caller, type SiteContext } from "@livingbudget/core";
import type { Tx } from "@livingbudget/db";
import { overLimit } from "./rate-limit";
import { sql, todayIn } from "./server";

// The plugin API (/api/v1), for the WordPress plugin, server to server. A site key comes in
// `Authorization: Bearer lbk_...`. No CORS headers: browsers never call this, so a key
// never has a reason to be in a page.

const STATUS: Record<LbError["code"], number> = { NOT_FOUND: 404, FORBIDDEN: 403, BAD_INPUT: 400, CONFLICT: 409, STALE: 409, LOCKED: 423 };

/** JSON with bigint amounts as integer cents (a string past 2^53) plus how the app shows them. */
const replacer = (_k: string, v: unknown) => {
  if (typeof v !== "bigint") return v;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : v.toString();
};
export const apiJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, replacer), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const fail = (status: number, code: string, message: string) => apiJson({ error: { code, message } }, status);

export interface SiteCall {
  tx: Tx;
  c: Caller;
  site: SiteContext;
  today: string;
}

/** Verify the key, limit the rate, and run the work as the site. Errors become plain answers. */
export async function asPlugin(req: Request, work: (call: SiteCall) => Promise<unknown>): Promise<Response> {
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!key) return fail(401, "UNAUTHORIZED", "Add the site key from Living Budget.");
  const auth = await verifySiteKey(sql(), key);
  if (!auth) return fail(401, "UNAUTHORIZED", "The site key is wrong or was revoked.");
  if (await overLimit(`plugin:${auth.siteId}`, RATE_LIMITS.plugin.limit, "plugin")) return fail(429, "SLOW_DOWN", "Too many requests. Try again in a minute.");
  try {
    const body = await asSite(sql(), auth, req.headers.get("x-lb-plugin-version"), async (tx, c, site) => {
      const [t] = await tx`SELECT timezone FROM tenants`;
      return work({ tx, c, site, today: todayIn(t!.timezone as string) });
    });
    return apiJson(body);
  } catch (e) {
    if (e instanceof LbError) return fail(STATUS[e.code], e.code, e.message);
    console.error("plugin api", e);
    return fail(500, "ERROR", "Something went wrong. Try again.");
  }
}

/** A JSON body of at most `max` bytes, or null. */
export async function readBody(req: Request, max = 512_000): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > max) return null;
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const badBody = () => fail(400, "BAD_INPUT", "Send a JSON object.");
