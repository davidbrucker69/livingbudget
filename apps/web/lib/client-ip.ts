import { isIP } from "node:net";

/**
 * The visitor's address as Railway's public edge reports it. Official docs name
 * `X-Real-IP` for the client's remote IP; the edge overwrites any copy the caller
 * sends. Do not use `X-Forwarded-For`: Railway does not promise a single entry or a
 * fixed hop count, and a visitor can write that header on paths that skip the edge.
 */
export function clientIpFromHeaders(h: { get(name: string): string | null }): string {
  const raw = h.get("x-real-ip")?.split(",")[0]?.trim() ?? "";
  return isIP(raw) ? raw : "unknown";
}

export const clientIp = (req: Request) => clientIpFromHeaders(req.headers);

/**
 * Railway's public edge always sets X-Real-IP. Local `next start` and CI do not, so a
 * missing address skips the IP bucket rather than putting every caller in one "unknown"
 * window. Account limits still apply.
 */
export function ipLimitKey(ip: string): string | null {
  return ip === "unknown" ? null : ip;
}

/** Paths the limiter must never touch: host cron and signed provider webhooks. */
export const RATE_LIMIT_EXEMPT_PREFIXES = ["/api/cron/", "/api/webhooks/"] as const;

export function isRateLimitExempt(path: string): boolean {
  return RATE_LIMIT_EXEMPT_PREFIXES.some((p) => path === p.slice(0, -1) || path.startsWith(p));
}
