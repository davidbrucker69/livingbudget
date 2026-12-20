import { unsubscribe } from "@livingbudget/core";
import { sql } from "@/lib/server";

export const dynamic = "force-dynamic";

/** One-click unsubscribe (RFC 8058): mail apps POST here with the link's token. */
export async function POST(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const r = await unsubscribe(sql(), t);
  return new Response(r ? "Unsubscribed." : "Not found.", { status: r ? 200 : 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
