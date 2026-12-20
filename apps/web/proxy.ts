import { NextResponse, type NextRequest } from "next/server";

// One public address. When APP_URL is set (https://livingbudget.com), pages opened on any
// other host, such as the Railway address, move there, so sign in cookies, email links and
// Stripe returns all live on one address. /api stays on every host: webhooks, the health
// check and the cron call keep working wherever they are pointed.
export function proxy(req: NextRequest) {
  const app = process.env.APP_URL;
  if (!app || req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  if (req.method !== "GET" && req.method !== "HEAD") return NextResponse.next();
  let want: URL;
  try {
    want = new URL(app);
  } catch {
    return NextResponse.next();
  }
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0]!.trim().toLowerCase();
  // A plain http visit to the public address moves to https. The edge normally does this
  // first; this covers a request that reaches the app with x-forwarded-proto http.
  const proto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0]!.trim().toLowerCase();
  const insecure = proto === "http" && want.protocol === "https:";
  if (!host || (host === want.host.toLowerCase() && !insecure)) return NextResponse.next();
  const to = new URL(req.nextUrl.pathname + req.nextUrl.search, want);
  return NextResponse.redirect(to, 308);
}

export const config = { matcher: ["/((?!_next/|icon.svg|manifest.webmanifest|sw.js|icon-192.png|icon-512.png|icon-maskable.png|apple-icon).*)"] };
