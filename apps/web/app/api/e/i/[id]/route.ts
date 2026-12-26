import { emailImage } from "@livingbudget/core";
import { sql } from "@/lib/server";

/** A picture used in campaign emails. Each upload has its own address, so it never changes. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const i = await emailImage(sql(), (await params).id);
  if (!i) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(i.bytes), { headers: { "Content-Type": i.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
}
