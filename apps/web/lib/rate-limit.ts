import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { LbError, RATE_LIMIT_MESSAGE, RATE_LIMITS, signupNotifyEmail, takeRateLimit, type RateLimitTake } from "@livingbudget/core";
import { clientIpFromHeaders, ipLimitKey } from "./client-ip";
import { sql } from "./server";
import { mailer } from "./services";

export { RATE_LIMIT_MESSAGE };
export { clientIp, clientIpFromHeaders, ipLimitKey, isRateLimitExempt, RATE_LIMIT_EXEMPT_PREFIXES } from "./client-ip";

async function noteBurst(bucket: string, key: string, take: RateLimitTake): Promise<void> {
  if (!take.burst) return;
  // Structured log for the host's log drain. The key is not written: it can be an
  // address, an email, or an account id.
  console.warn(JSON.stringify({ event: "rate_limit_burst", bucket, alert: take.alert }));
  if (!take.alert) return;
  try {
    await mailer().send({
      to: signupNotifyEmail(),
      subject: "Living Budget rate limit burst",
      text: `A request key hit a rate limit repeatedly.\n\nBucket: ${bucket}\nThe key itself is not included.\n`,
    });
  } catch (e) {
    console.error("rate limit burst mail failed", { error: (e as Error).message });
  }
}

/** Take one hit. Throws a friendly LOCKED error when the caller is over the limit. */
export async function enforceLimit(bucket: string, key: string, limit: number, windowSeconds: number): Promise<void> {
  const take = await takeRateLimit(sql(), { bucket, key, limit, windowSeconds });
  await noteBurst(bucket, key, take);
  if (!take.allowed) throw new LbError("LOCKED", RATE_LIMIT_MESSAGE);
}

/** Same as enforceLimit, as a 429 response for a route. Null means the call may go ahead. */
export async function limitOr429(
  bucket: string,
  key: string,
  limit: number,
  windowSeconds: number,
  body: unknown = { error: "slow_down", error_description: RATE_LIMIT_MESSAGE },
): Promise<Response | null> {
  const take = await takeRateLimit(sql(), { bucket, key, limit, windowSeconds });
  await noteBurst(bucket, key, take);
  if (take.allowed) return null;
  return new Response(JSON.stringify(body), {
    status: 429,
    headers: { "content-type": "application/json", "cache-control": "no-store", "retry-after": String(windowSeconds) },
  });
}

export async function visitorIp(): Promise<string> {
  return clientIpFromHeaders(await headers());
}

/** Per-account and per-IP limits for a signed-in person. */
export async function limitAccount(bucket: string, userId: string, userLimit: number, ipLimit: number, windowSeconds: number): Promise<void> {
  await enforceLimit(`${bucket}_user`, userId, userLimit, windowSeconds);
  const ip = ipLimitKey(await visitorIp());
  if (ip) await enforceLimit(`${bucket}_ip`, ip, ipLimit, windowSeconds);
}

export async function limitAccountOr429(
  bucket: string,
  userId: string,
  userLimit: number,
  ipLimit: number,
  windowSeconds: number,
): Promise<Response | null> {
  const userHit = await limitOr429(`${bucket}_user`, userId, userLimit, windowSeconds, { error: RATE_LIMIT_MESSAGE });
  if (userHit) return userHit;
  const ip = ipLimitKey(await visitorIp());
  if (!ip) return null;
  return limitOr429(`${bucket}_ip`, ip, ipLimit, windowSeconds, { error: RATE_LIMIT_MESSAGE });
}

/** General signed-in server action budget. Counted once per request even if requireUser runs twice. */
export const limitSignedInAction = cache(async (userId: string): Promise<void> => {
  const action = RATE_LIMITS.action;
  await limitAccount("action", userId, action.user, action.ip, action.windowSeconds);
});

/** Tighter budget for an expensive signed-in call, after the general action budget. */
export async function limitSignedIn(userId: string, kind: "export" | "checkup" | "import" | "checkout" | "bank" | "assistant"): Promise<void> {
  await limitSignedInAction(userId);
  const row = RATE_LIMITS[kind];
  await limitAccount(kind, userId, row.user, row.ip, row.windowSeconds);
}

/** Tighter budget only: the general action budget already ran in requireUser. */
export async function limitSignedInKind(userId: string, kind: "export" | "checkup" | "import" | "checkout" | "bank" | "assistant"): Promise<void> {
  const row = RATE_LIMITS[kind];
  await limitAccount(kind, userId, row.user, row.ip, row.windowSeconds);
}

export async function overLimit(key: string, limit: number, bucket = "legacy", windowSeconds = 60): Promise<boolean> {
  const take = await takeRateLimit(sql(), { bucket, key, limit, windowSeconds });
  await noteBurst(bucket, key, take);
  return !take.allowed;
}
