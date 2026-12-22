import { clientIp, overLimit } from "@/lib/assistant";
import { deliverReport } from "@/lib/budget-checkup-mail";
import { validateCheckupInput, validEmail } from "@/lib/budget-checkup";
import { sql } from "@/lib/server";
import { mailer } from "@/lib/services";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** Email a visitor their free Budget Checkup report and save the lead. No account needed. */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (overLimit("tool-report-ip:" + ip, 6)) return reply({ ok: false, error: "Too many requests. Please wait a minute and try again." }, 429);

  const raw = await req.text();
  if (raw.length > 32_768) return reply({ ok: false, error: "That request is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return reply({ ok: false, error: "Send the form as JSON." }, 400);
  }

  // A hidden field people never fill in. Bots that fill it get a quiet success and nothing is sent.
  if (typeof body.website === "string" && body.website.trim() !== "") return reply({ ok: true, emailed: true });

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!validEmail(email)) return reply({ ok: false, error: "Enter a valid email address, like you@example.com." }, 400);
  if (body.firstName !== undefined && body.firstName !== null && (typeof body.firstName !== "string" || body.firstName.length > 60))
    return reply({ ok: false, error: "First name must be 60 characters or fewer." }, 400);
  const firstName = typeof body.firstName === "string" ? body.firstName.replace(/\s+/g, " ").trim() || null : null;

  const checked = validateCheckupInput(body);
  if (!checked.ok) return reply({ ok: false, error: checked.error }, 400);

  if (overLimit("tool-report-email:" + email, 3)) return reply({ ok: false, error: "That email already asked for a few reports. Please wait a minute and try again." }, 429);

  const out = await deliverReport(
    {
      mailer: mailer(),
      saveLead: async (l) => {
        await sql()`SELECT lb_tool_lead_add(${l.email}, ${l.firstName}, ${l.mode}, ${l.incomeCents}, ${l.lockedTotalCents}, ${l.plannedFlexibleCents}, ${l.actualFlexibleCents}, ${l.driftCents})`;
      },
    },
    { email, firstName, input: checked.input },
  );

  if (out.emailed !== "sent") {
    if (out.saved) return reply({ ok: true, emailed: false, message: "We saved your request, but the email could not be sent right now. You can still start your free trial below." });
    return reply({ ok: false, error: "We could not send your report right now. Please try again in a few minutes." }, 503);
  }
  return reply({ ok: true, emailed: true });
}
