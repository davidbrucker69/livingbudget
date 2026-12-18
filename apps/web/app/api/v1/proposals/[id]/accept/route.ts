import { decideFromSite } from "@livingbudget/core";
import { asPlugin, badBody, readBody } from "@/lib/plugin-api";

// Accept a suggestion from WordPress: only on a site whose owner allowed decisions there.
// Takes the suggestion id and, optionally, the person's own amount (edited_to_cents); never an engine amount.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req, 4000);
  if (!body || !UUID.test(id)) return badBody();
  const raw = body.edited_to_cents;
  let edited: bigint | undefined;
  if (raw !== undefined && raw !== null) {
    if (!((typeof raw === "number" && Number.isSafeInteger(raw)) || (typeof raw === "string" && /^\d{1,15}$/.test(raw)))) return badBody();
    edited = BigInt(raw);
  }
  return asPlugin(req, async ({ tx, c, site }) => decideFromSite(tx, c, site, id, { action: "accept", editedToCents: edited, wpUser: body.wp_user }));
}
