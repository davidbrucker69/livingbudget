import { ordersFrom, siteLicense } from "@livingbudget/core";
import { asPlugin } from "@/lib/plugin-api";

// The Pro license check (spec 3.2 GET /v1/plugin/license), and how far back this site may send orders.
export const dynamic = "force-dynamic";

export const GET = (req: Request) => asPlugin(req, async ({ c, site, today }) => ({ ...siteLicense(c, site), ordersFrom: ordersFrom(site, today) }));
