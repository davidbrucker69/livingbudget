import "server-only";
import { RATE_LIMIT_MESSAGE, RATE_LIMITS } from "@livingbudget/core";
import { limitAccountOr429 } from "@/lib/rate-limit";
import { requireUser } from "@/lib/server";

/** Signed-in export budget. A refused call answers 429 with a plain sentence. */
export async function limitExport(): Promise<Response | null> {
  const { userId } = await requireUser();
  const row = RATE_LIMITS.export;
  return limitAccountOr429("export", userId, row.user, row.ip, row.windowSeconds);
}

export const exportLimited = () =>
  new Response(RATE_LIMIT_MESSAGE, { status: 429, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
