import type { Sql } from "@livingbudget/db";

// Shared request limits (migration 0033). Counters live in Postgres so every Railway
// replica sees the same window, and a deploy does not reset them. Keys are hashed in
// the database; this module never logs a raw account id, address, or email.

export interface RateLimitTake {
  allowed: boolean;
  burst: boolean;
  alert: boolean;
}

/** Friendly words for a person who hit a limit. Routes and forms reuse this. */
export const RATE_LIMIT_MESSAGE = "You're doing that a bit quickly. Wait a few minutes and try again.";

/**
 * Record one hit for `bucket` + `key` and say whether it is still inside `limit` in
 * `windowSeconds`. A refused hit is not counted. `alert` is true at most once an hour
 * when the same key has been refused five times in 15 minutes.
 */
const OPEN: RateLimitTake = { allowed: true, burst: false, alert: false };

export async function takeRateLimit(
  sql: Sql,
  opts: { bucket: string; key: string; limit: number; windowSeconds: number },
): Promise<RateLimitTake> {
  try {
    const [row] = await sql`SELECT allowed, burst, alert FROM lb_rate_limit_take(${opts.bucket}, ${opts.key}, ${opts.limit}, ${opts.windowSeconds})`;
    return {
      allowed: Boolean(row?.allowed),
      burst: Boolean(row?.burst),
      alert: Boolean(row?.alert),
    };
  } catch (e) {
    // Fail open: a missing table or a brief database error must not 500 every
    // signed-in action. Health checks do not touch this path. The key is not logged.
    console.error(JSON.stringify({ event: "rate_limit_unavailable", bucket: opts.bucket, error: (e as Error).message }));
    return OPEN;
  }
}

/**
 * Named budgets. Defaults chosen here: generous enough that a person using the app
 * never hits them, tight enough that a script cannot burn CPU, mail, Stripe, or Plaid.
 */
export const RATE_LIMITS = {
  /** Any signed-in server action. */
  action: { user: 180, ip: 360, windowSeconds: 60 },
  /** File downloads: JSON, CSV, Excel, PDF. */
  export: { user: 20, ip: 40, windowSeconds: 15 * 60 },
  /** Engine runs. */
  checkup: { user: 20, ip: 40, windowSeconds: 15 * 60 },
  /** Bank-file and books imports. */
  import: { user: 12, ip: 24, windowSeconds: 15 * 60 },
  /** Stripe Checkout and the billing portal. */
  checkout: { user: 10, ip: 20, windowSeconds: 15 * 60 },
  /** Manual Plaid link and sync. */
  bank: { user: 12, ip: 24, windowSeconds: 15 * 60 },
  /** MCP and in-app assistant calls, per account. */
  assistant: { user: 120, ip: 240, windowSeconds: 60 },
  /** MCP, per connection (same budget as before, now shared). */
  mcp: { limit: 120, windowSeconds: 60 },
  /** WordPress plugin API, per site. */
  plugin: { limit: 120, windowSeconds: 60 },
  /** Open sign-up: scrypt plus confirmation mail. */
  signup: { ip: 5, windowSeconds: 60 * 60 },
  /** Dynamic OAuth client registration. */
  register: { ipMinute: 10, ipDay: 20, minuteSeconds: 60, daySeconds: 24 * 60 * 60 },
  /** OAuth token endpoint. */
  token: { ip: 60, windowSeconds: 60 },
  /** Public Budget Checkup report mail. */
  reportIp: { ip: 6, windowSeconds: 60 },
  reportEmail: { email: 3, windowSeconds: 60 },
} as const;
