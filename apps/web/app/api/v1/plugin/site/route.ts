import { ordersFrom, siteOverview } from "@livingbudget/core";
import { asPlugin } from "@/lib/plugin-api";
import { appUrl } from "@/lib/services";

// What the plugin shows: the site, its license, its budget's latest checkup and store sales.
export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  asPlugin(req, async ({ tx, c, site, today }) => {
    const o = await siteOverview(tx, c, site);
    return { ...o, ordersFrom: ordersFrom(site, today), links: { budget: o.budget ? `${appUrl()}/app/${c.tenantId}/budget/${o.budget.id}` : `${appUrl()}/app/${c.tenantId}` } };
  });
