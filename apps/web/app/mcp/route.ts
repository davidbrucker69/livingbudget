import { verifyAssistantToken } from "@livingbudget/core";
import { authInfoFor } from "@livingbudget/mcp";
import { CORS, json, mcp, overLimit, preflight, resourceMetadataUrl, resourceUrl } from "@/lib/assistant";
import { sql } from "@/lib/server";

// The Living Budget MCP endpoint. Every request carries a bearer token from /oauth/token; the
// token names one person in one household or business, and the tools act only there.
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const challenge = (description: string) =>
  json({ error: "invalid_token", error_description: description }, 401, {
    "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}", error="invalid_token"`,
  });

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return challenge("Sign in to Living Budget to connect.");
  const auth = await verifyAssistantToken(sql(), token);
  if (!auth) return challenge("The token is wrong, expired or was revoked.");
  if (overLimit(`mcp:${auth.connectionId}`, 120)) return json({ error: "slow_down", error_description: "Too many requests. Try again in a minute." }, 429);
  const res = await mcp().fetch(req, { authInfo: authInfoFor(token, auth, resourceUrl()) });
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// Stateless: no session stream to open or close.
const notAllowed = () => new Response("Method not allowed.", { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
export const GET = notAllowed;
export const DELETE = notAllowed;
