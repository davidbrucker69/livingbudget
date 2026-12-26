import { createHash, createHmac, generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  accountTypeOf,
  isCardPaymentIn,
  basePrice,
  extraPrice,
  formEncode,
  PlaidError,
  plaidAmountCents,
  PRICES,
  pullChanges,
  seal,
  sealKeyReady,
  unseal,
  verifyPlaidWebhook,
  verifyStripeSignature,
  type SyncPage,
} from "../src/index.js";

const KEY = "11".repeat(32);

describe("seal", () => {
  it("opens only with the same key and purpose", () => {
    const s = seal("access-sandbox-123", "plaid_access_token", KEY);
    expect(s).not.toContain("access-sandbox");
    expect(unseal(s, "plaid_access_token", KEY)).toBe("access-sandbox-123");
    expect(() => unseal(s, "other", KEY)).toThrow();
    expect(() => unseal(s, "plaid_access_token", "22".repeat(32))).toThrow();
    expect(sealKeyReady("short")).toBe(false);
    expect(sealKeyReady(KEY)).toBe(true);
    expect(() => seal("x", "p", "")).toThrow();
  });
});

describe("plaid", () => {
  it("turns Plaid amounts into our signed cents exactly", () => {
    expect(plaidAmountCents(12.34)).toBe(-1234n);
    expect(plaidAmountCents(-2500)).toBe(250000n);
    expect(plaidAmountCents(0.1 + 0.2)).toBe(-30n);
    expect(plaidAmountCents(1999.99)).toBe(-199999n);
  });

  it("knows a payment received on a card by Plaid's label", () => {
    const t = (amount: number, primary: string, detailed: string) => ({ amount, personal_finance_category: { primary, detailed } });
    expect(isCardPaymentIn(t(-50, "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"), "credit_card")).toBe(true);
    expect(isCardPaymentIn(t(-50, "TRANSFER_IN", "TRANSFER_IN_ACCOUNT_TRANSFER"), "credit_card")).toBe(true);
    // The paying side, a refund, a charge, or no label at all are not.
    expect(isCardPaymentIn(t(-50, "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"), "checking")).toBe(false);
    expect(isCardPaymentIn(t(-50, "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_SHOES"), "credit_card")).toBe(false);
    expect(isCardPaymentIn(t(50, "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"), "credit_card")).toBe(false);
    expect(isCardPaymentIn({ amount: -50, personal_finance_category: null }, "credit_card")).toBe(false);
  });

  it("maps account types", () => {
    expect(accountTypeOf("depository", "checking")).toBe("checking");
    expect(accountTypeOf("depository", "savings")).toBe("savings");
    expect(accountTypeOf("credit", "credit card")).toBe("credit_card");
    expect(accountTypeOf("loan", "mortgage")).toBe("loan");
    expect(accountTypeOf("other", null)).toBe("other");
  });

  it("pages through changes and restarts when Plaid asks", async () => {
    const t = (id: string) => ({ transaction_id: id, account_id: "a", amount: 1, date: "2027-01-01", pending: false });
    let calls = 0;
    const pages: Record<string, SyncPage> = {
      start: { added: [t("1")], modified: [], removed: [], next_cursor: "c1", has_more: true },
      c1: { added: [t("2")], modified: [], removed: [{ transaction_id: "9" }], next_cursor: "c2", has_more: false },
    };
    const fake = {
      async syncPage(_tok: string, cursor: string | null) {
        calls += 1;
        if (calls === 2) throw new PlaidError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION", "TRANSACTIONS_ERROR", 400);
        return pages[cursor ?? "start"]!;
      },
    };
    const r = await pullChanges(fake, "tok", null);
    expect(r.added.map((x) => x.transaction_id)).toEqual(["1", "2"]);
    expect(r.removed).toEqual(["9"]);
    expect(r.cursor).toBe("c2");
    expect(calls).toBe(4);
  });

  it("verifies a webhook signed by Plaid's key over the exact body", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = { ...publicKey.export({ format: "jwk" }), alg: "ES256", kid: "k1", use: "sig", created_at: 1, expired_at: null };
    const body = JSON.stringify({ webhook_type: "TRANSACTIONS", webhook_code: "SYNC_UPDATES_AVAILABLE", item_id: "item-1" });
    const now = 1_800_000_000;
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const make = (b: string, iat = now, kid = "k1") => {
      const head = enc({ alg: "ES256", kid, typ: "JWT" });
      const claims = enc({ iat, request_body_sha256: createHash("sha256").update(b).digest("hex") });
      const sig = sign("sha256", Buffer.from(`${head}.${claims}`), { key: privateKey, dsaEncoding: "ieee-p1363" });
      return `${head}.${claims}.${sig.toString("base64url")}`;
    };
    const keyOf = async (kid: string) => (kid === "k1" ? jwk : null);
    expect(await verifyPlaidWebhook(body, make(body), keyOf, now)).toBe(true);
    expect(await verifyPlaidWebhook(body + " ", make(body), keyOf, now)).toBe(false);
    expect(await verifyPlaidWebhook(body, make(body, now - 600), keyOf, now)).toBe(false);
    expect(await verifyPlaidWebhook(body, make(body, now, "k2"), keyOf, now)).toBe(false);
    expect(await verifyPlaidWebhook(body, null, keyOf, now)).toBe(false);
    const other = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const forged = make(body).split(".");
    forged[2] = sign("sha256", Buffer.from(`${forged[0]}.${forged[1]}`), { key: other.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
    expect(await verifyPlaidWebhook(body, forged.join("."), keyOf, now)).toBe(false);
  });
});

describe("stripe", () => {
  it("has the spec's prices", () => {
    expect(basePrice("personal_paid", "month").amountCents).toBe(499);
    expect(basePrice("personal_paid", "year").amountCents).toBe(4800);
    expect(basePrice("business_paid", "month").amountCents).toBe(2900);
    expect(basePrice("business_paid", "year").amountCents).toBe(27800);
    expect(basePrice("business_multi", "month").amountCents).toBe(5900);
    expect(basePrice("business_multi", "year").amountCents).toBe(56600);
    expect(basePrice("plugin_pro", "year").amountCents).toBe(9900);
    expect(extraPrice("month").amountCents).toBe(100);
    expect(extraPrice("year").amountCents).toBe(1200);
    expect(new Set(PRICES.map((p) => p.lookupKey)).size).toBe(PRICES.length);
  });

  it("form encodes nested params the way Stripe reads them", () => {
    const q = formEncode({ mode: "subscription", line_items: [{ price: "p_1", quantity: 1 }], subscription_data: { metadata: { tenant_id: "t" } }, skip: undefined });
    expect(q.map(decodeURIComponent)).toEqual([
      "mode=subscription",
      "line_items[0][price]=p_1",
      "line_items[0][quantity]=1",
      "subscription_data[metadata][tenant_id]=t",
    ]);
  });

  it("accepts only a fresh signature from the endpoint secret", () => {
    const secret = "whsec_test_secret";
    const body = '{"id":"evt_1"}';
    const now = 1_800_000_000;
    const sig = (t: number, s = secret) => `t=${t},v1=${createHmac("sha256", s).update(`${t}.${body}`).digest("hex")}`;
    expect(verifyStripeSignature(body, sig(now), secret, now)).toBe(true);
    expect(verifyStripeSignature(body, sig(now - 400), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sig(now, "whsec_other"), secret, now)).toBe(false);
    expect(verifyStripeSignature(body + "x", sig(now), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sig(now), "", now)).toBe(false);
  });
});

describe("mail", () => {
  it("sends through SendGrid with click tracking off, and stays off with no key", async () => {
    const { mailerFromEnv, simpleMail } = await import("../src/index.js");
    const sent: { url: string; body: Record<string, unknown>; auth: string }[] = [];
    const f = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
      sent.push({ url, body: JSON.parse(init.body!), auth: init.headers.authorization! });
      return { ok: true, status: 202, json: async () => ({}) };
    };
    expect(mailerFromEnv({}, f).live).toBe(false);
    expect(mailerFromEnv({ SENDGRID_API_KEY: "SG.x", MAIL_FROM: "not an email" }, f).live).toBe(false);
    const m = mailerFromEnv({ SENDGRID_API_KEY: "SG.test", MAIL_FROM: "hello@example.test" }, f);
    const mail = simpleMail("to@example.test", "Subject", ["Hi <b>", "Line"], { label: "Go", url: "https://app.example.test/x?a=1&b=2" });
    expect(mail.html).toContain("Hi &lt;b&gt;");
    expect(mail.html).toContain("a=1&amp;b=2");
    expect(await m.send(mail)).toBe("sent");
    expect(sent[0]!.url).toBe("https://api.sendgrid.com/v3/mail/send");
    expect(sent[0]!.auth).toBe("Bearer SG.test");
    expect(sent[0]!.body).toMatchObject({ from: { email: "hello@example.test", name: "Living Budget" }, reply_to: { email: "support@livingbudget.com" }, tracking_settings: { click_tracking: { enable: false } } });
  });
});
