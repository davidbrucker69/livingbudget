import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ASSISTANT_SCOPES } from "@livingbudget/core";
import { mcpHandler } from "@livingbudget/mcp";
import { sql } from "./server";
import { appUrl } from "./services";

// The assistant connector's addresses. The MCP endpoint is the protected resource; the app
// itself is the authorization server.

export const issuer = () => appUrl();
export const resourceUrl = () => `${appUrl()}/api/mcp`;
export const resourceMetadataUrl = () => `${appUrl()}/.well-known/oauth-protected-resource/api/mcp`;

/** A resource parameter names this server when it matches, ignoring one trailing slash. */
export const isOurResource = (r: string) => r.replace(/\/$/, "") === resourceUrl();

export function protectedResourceMetadata() {
  return {
    resource: resourceUrl(),
    authorization_servers: [issuer()],
    scopes_supported: [...ASSISTANT_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Living Budget",
  };
}

export function authorizationServerMetadata() {
  const base = issuer();
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    scopes_supported: [...ASSISTANT_SCOPES],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

/** The OAuth and MCP endpoints take no cookies, so any origin may call them. */
export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-method, mcp-name",
  "access-control-expose-headers": "www-authenticate",
  "access-control-max-age": "86400",
};

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...headers } });

export const preflight = () => new Response(null, { status: 204, headers: CORS });

/** A small fixed-window limit per key, per server process. Enough to blunt a runaway client. */
const windows = new Map<string, { start: number; n: number }>();
export function overLimit(key: string, perMinute: number): boolean {
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start > 60_000) {
    if (windows.size > 10_000) windows.clear();
    windows.set(key, { start: now, n: 1 });
    return false;
  }
  w.n += 1;
  return w.n > perMinute;
}

export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

/**
 * Fetch a Client ID Metadata Document: https only, a public address only, no redirects, five
 * seconds and 64 KB at most. Known limit: the address is checked by a lookup just before the
 * fetch, so a name that changes between the two is not caught.
 */
export async function fetchClientMetadata(url: string): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.username || u.password || u.port) throw new Error("bad metadata address");
  if (isIP(u.hostname.replace(/^\[|\]$/g, ""))) throw new Error("metadata address is an IP");
  const addresses = await lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => privateAddress(a.address))) throw new Error("metadata address is private");
  const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" } });
  if (!res.ok || !res.body) throw new Error(`metadata answered ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65_536) {
      await reader.cancel();
      throw new Error("metadata too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const g = globalThis as unknown as { lbMcp?: ReturnType<typeof mcpHandler> };
export function mcp() {
  g.lbMcp ??= mcpHandler({ sql: sql(), appUrl: appUrl() });
  return g.lbMcp;
}
