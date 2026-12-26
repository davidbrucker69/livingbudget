import { recordClick } from "@livingbudget/core";
import { sql } from "@/lib/server";

export const dynamic = "force-dynamic";

// A link in a campaign email: count the click, then go on. Only links this server signed lead
// anywhere, so the address cannot be used to send people to another site.
async function go(params: Promise<{ token: string }>, count: boolean) {
  const url = await recordClick(sql(), (await params).token, count);
  return url ? new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store, private" } }) : new Response("Not found", { status: 404 });
}
export const GET = (_req: Request, { params }: { params: Promise<{ token: string }> }) => go(params, true);
/** Mail scanners often only look; that is not a click. */
export const HEAD = (_req: Request, { params }: { params: Promise<{ token: string }> }) => go(params, false);
