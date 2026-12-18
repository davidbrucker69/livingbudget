import { syncWooOrders } from "@livingbudget/core";
import { asPlugin, badBody, readBody } from "@/lib/plugin-api";

// WooCommerce orders from the plugin, up to 500 a call. An order sent again replaces itself.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await readBody(req);
  if (!body) return badBody();
  return asPlugin(req, async ({ tx, c, site, today }) => syncWooOrders(tx, c, site, body.orders, today));
}
