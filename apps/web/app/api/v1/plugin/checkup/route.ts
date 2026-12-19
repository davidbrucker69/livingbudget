import { runSiteCheckup } from "@livingbudget/core";
import { asPlugin } from "@/lib/plugin-api";

// Run a checkup on the site's budget now. The engine runs here, never in WordPress.
export const dynamic = "force-dynamic";

export const POST = (req: Request) => asPlugin(req, async ({ tx, c, site, today }) => runSiteCheckup(tx, c, site, today));
