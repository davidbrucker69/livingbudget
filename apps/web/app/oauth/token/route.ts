import { exchangeAuthorizationCode, RATE_LIMITS, refreshAssistantTokens, type TokenSet } from "@livingbudget/core";
import { clientIp, isOurResource, json, preflight } from "@/lib/assistant";
import { ipLimitKey, overLimit } from "@/lib/rate-limit";
import { sql } from "@/lib/server";

// The token endpoint: authorization_code (with PKCE) and refresh_token. Public clients only.
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const err = (error: string, description: string, status = 400) => json({ error, error_description: description }, status);

const tokens = (t: TokenSet) =>
  json({ access_token: t.accessToken, token_type: "Bearer", expires_in: t.expiresIn, refresh_token: t.refreshToken, scope: t.scopes.join(" ") });

async function params(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json()) as Record<string, unknown>;
    return new URLSearchParams(Object.entries(body).filter(([, v]) => typeof v === "string") as [string, string][]);
  }
  return new URLSearchParams(await req.text());
}

export async function POST(req: Request) {
  const tokenIp = ipLimitKey(clientIp(req));
  if (tokenIp && (await overLimit(`token:${tokenIp}`, RATE_LIMITS.token.ip, "token"))) return err("slow_down", "Too many requests. Try again in a minute.", 429);
  let p: URLSearchParams;
  try {
    p = await params(req);
  } catch {
    return err("invalid_request", "Send the token request as a form.");
  }
  const clientId = p.get("client_id");
  if (!clientId) return err("invalid_client", "client_id is required.", 401);
  const resource = p.get("resource");
  if (resource && !isOurResource(resource)) return err("invalid_target", "This server only issues tokens for its own MCP endpoint.");

  switch (p.get("grant_type")) {
    case "authorization_code": {
      const code = p.get("code");
      const redirectUri = p.get("redirect_uri");
      const verifier = p.get("code_verifier");
      if (!code || !redirectUri || !verifier) return err("invalid_request", "code, redirect_uri and code_verifier are required.");
      const t = await exchangeAuthorizationCode(sql(), { code, clientId, redirectUri, codeVerifier: verifier, resource: resource ? resource.replace(/\/$/, "") : null });
      return t ? tokens(t) : err("invalid_grant", "The code is wrong, used or expired, or does not match this client.");
    }
    case "refresh_token": {
      const refresh = p.get("refresh_token");
      if (!refresh) return err("invalid_request", "refresh_token is required.");
      const t = await refreshAssistantTokens(sql(), { refreshToken: refresh, clientId });
      return t ? tokens(t) : err("invalid_grant", "The refresh token is wrong, used or expired, or the connection was ended.");
    }
    default:
      return err("unsupported_grant_type", "Use authorization_code or refresh_token.");
  }
}
