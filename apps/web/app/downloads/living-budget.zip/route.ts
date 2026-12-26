import { join } from "node:path";
import { pluginZip } from "@/lib/plugin-zip";

// The WordPress plugin to download, made once when the site is built.
export const dynamic = "force-static";

export const GET = () =>
  new Response(new Uint8Array(pluginZip(join(process.cwd(), "../../plugins/wordpress/living-budget"))), {
    // Short, so a new version reaches people soon after a deploy.
    headers: { "content-type": "application/zip", "cache-control": "public, max-age=300", "content-disposition": 'attachment; filename="living-budget.zip"' },
  });
