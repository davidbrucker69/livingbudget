import { createPublicKey, verify } from "node:crypto";

// SendGrid's signed event webhook: delivered, bounced, dropped and spam reports. The
// signature is ECDSA over the timestamp header followed by the raw body.

const MAX_AGE_MS = 24 * 3_600_000;

/** True when the body was signed by SendGrid with the key from its settings page, within a day. */
export function verifySendGridEvents(body: string, signature: string | null, timestamp: string | null, publicKey: string, now = Date.now()): boolean {
  if (!signature || !timestamp || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now - Number(timestamp) * 1000) > MAX_AGE_MS) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey.trim(), "base64"), format: "der", type: "spki" });
    return verify("sha256", Buffer.from(timestamp + body), key, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

export type MailEventKind = "delivered" | "bounce" | "complaint" | "dropped";
export interface MailEvent {
  kind: MailEventKind;
  campaign: string;
  member: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The events that belong to a campaign email. A "blocked" bounce is temporary, so it is left out. */
export function campaignEvents(body: string): MailEvent[] {
  const list: unknown = JSON.parse(body);
  if (!Array.isArray(list)) return [];
  const out: MailEvent[] = [];
  for (const e of list as Record<string, unknown>[]) {
    const campaign = e?.lb_campaign;
    const member = e?.lb_member;
    if (typeof campaign !== "string" || typeof member !== "string" || !/^[a-z0-9-]{1,60}$/.test(campaign) || !UUID.test(member)) continue;
    const kind: MailEventKind | null =
      e.event === "delivered" ? "delivered" : e.event === "bounce" && e.type !== "blocked" ? "bounce" : e.event === "spamreport" ? "complaint" : e.event === "dropped" ? "dropped" : null;
    if (kind) out.push({ kind, campaign, member });
  }
  return out;
}
