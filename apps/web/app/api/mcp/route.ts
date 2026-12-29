import { ASSISTANT_SCOPES, RATE_LIMITS, verifyAssistantToken } from "@livingbudget/core";
import { authInfoFor } from "@livingbudget/mcp";
import { CORS, json, mcp, preflight, resourceMetadataUrl, resourceUrl } from "@/lib/assistant";
import { clientIp } from "@/lib/client-ip";
import { ipLimitKey, overLimit } from "@/lib/rate-limit";
import { sql } from "@/lib/server";

// The Living Budget MCP endpoint (Streamable HTTP JSON-RPC 2.0). Every request carries a bearer
// token from /oauth/token; the token names one person in one household or business, and the tools
// act only there.
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const SCOPE_LIST = ASSISTANT_SCOPES.join(" ");

const challenge = (description: string) =>
  json({ error: "invalid_token", error_description: description }, 401, {
    "www-authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}", scope="${SCOPE_LIST}", error="invalid_token"`,
  });

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return challenge("Sign in to Living Budget to connect.");
  const auth = await verifyAssistantToken(sql(), token);
  if (!auth) return challenge("The token is wrong, expired or was revoked.");
  if (await overLimit(`mcp:${auth.connectionId}`, RATE_LIMITS.mcp.limit, "mcp")) {
    return json({ error: "slow_down", error_description: "Too many requests. Try again in a minute." }, 429);
  }
  if (await overLimit(`mcp-user:${auth.userId}`, RATE_LIMITS.assistant.user, "assistant_user")) {
    return json({ error: "slow_down", error_description: "Too many requests. Try again in a minute." }, 429);
  }
  const mcpIp = ipLimitKey(clientIp(req));
  if (mcpIp && (await overLimit(`mcp-ip:${mcpIp}`, RATE_LIMITS.assistant.ip, "assistant_ip"))) {
    return json({ error: "slow_down", error_description: "Too many requests. Try again in a minute." }, 429);
  }
  const res = await mcp().fetch(req, { authInfo: authInfoFor(token, auth, resourceUrl()) });
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// Stateless Streamable HTTP: no server-initiated SSE stream on GET, and DELETE closes cleanly.
export const GET = () => new Response("Method not allowed. Send MCP JSON-RPC requests with POST.", { status: 405, headers: { allow: "POST, DELETE, OPTIONS", ...CORS } });
export const DELETE = () => new Response(null, { status: 204, headers: CORS });
