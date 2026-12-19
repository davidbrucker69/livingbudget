import { siteLicense } from "@livingbudget/core";
import { asPlugin } from "@/lib/plugin-api";

// The Pro license check (spec 3.2 GET /v1/plugin/license).
export const dynamic = "force-dynamic";

export const GET = (req: Request) => asPlugin(req, async ({ c, site }) => siteLicense(c, site));
