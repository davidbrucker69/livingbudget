import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { campaignEvents, verifySendGridEvents } from "../src/index.js";

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const KEY = publicKey.export({ format: "der", type: "spki" }).toString("base64");
const member = "11111111-1111-4111-8111-111111111111";

describe("SendGrid events", () => {
  it("accepts only a fresh body signed with the key", () => {
    const now = 1_797_000_000_000;
    const ts = String(now / 1000);
    const body = "[]";
    const sig = sign("sha256", Buffer.from(ts + body), privateKey).toString("base64");
    expect(verifySendGridEvents(body, sig, ts, KEY, now)).toBe(true);
    expect(verifySendGridEvents("[1]", sig, ts, KEY, now)).toBe(false);
    expect(verifySendGridEvents(body, sig, ts, KEY, now + 2 * 86_400_000)).toBe(false);
    expect(verifySendGridEvents(body, null, ts, KEY, now)).toBe(false);
    expect(verifySendGridEvents(body, sig, ts, "nonsense", now)).toBe(false);
  });

  it("keeps campaign events and leaves out temporary blocks and other mail", () => {
    const ids = { lb_campaign: "c-1", lb_member: member };
    const body = JSON.stringify([{ event: "delivered", ...ids }, { event: "bounce", type: "blocked", ...ids }, { event: "bounce", type: "bounce", ...ids }, { event: "spamreport", ...ids }, { event: "delivered" }, { event: "open", ...ids }]);
    expect(campaignEvents(body).map((e) => e.kind)).toEqual(["delivered", "bounce", "complaint"]);
  });
});
