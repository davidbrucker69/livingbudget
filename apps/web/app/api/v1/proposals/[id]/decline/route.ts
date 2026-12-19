import { decideFromSite } from "@livingbudget/core";
import { asPlugin, badBody, readBody } from "@/lib/plugin-api";

// Decline a suggestion from WordPress: only on a site whose owner allowed decisions there.
// Takes the suggestion id; never an engine amount.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req, 4000);
  if (!body || !UUID.test(id)) return badBody();
  return asPlugin(req, async ({ tx, c, site }) => decideFromSite(tx, c, site, id, { action: "decline", wpUser: body.wp_user }));
}
