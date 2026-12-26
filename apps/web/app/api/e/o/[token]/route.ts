import { recordOpen } from "@livingbudget/core";
import { sql } from "@/lib/server";

export const dynamic = "force-dynamic";

// A clear 1x1 GIF.
const DOT = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** The picture at the end of a campaign email. Loading it counts as an open. The answer is the same for any address. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    await recordOpen(sql(), (await params).token);
  } catch (e) {
    console.error("open not counted", { error: (e as Error).message });
  }
  return new Response(DOT, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, private" } });
}
