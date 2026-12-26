import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { NoMailer, type Mail, type Mailer, type Stripe } from "@livingbudget/connectors";
import {
  centralTime,
  createTenant,
  handleStripeEvent,
  notifyCheckoutCompleted,
  notifyNewSignup,
  signUp,
  signupAlertMail,
  startCheckout,
  trialCheckoutAlertMail,
  welcomeMail,
} from "../src/index.js";

// Signup emails (105A) with made up people and a mailer that keeps messages in memory:
// the internal alerts, the one welcome email per login, and mail failures that never throw.

const AT = new Date("2026-12-19T21:51:00Z"); // 3:51 PM CST
const DASHES = /[\u2013\u2014]/;

class BrokenMailer implements Mailer {
  readonly live = true;
  async send(): Promise<"sent" | "not_sent"> {
    throw new Error("SendGrid 500");
  }
}

class FakeStripe {
  subs = new Map<string, Record<string, unknown>>();
  n = 0;
  tag = randomBytes(4).toString("hex");
  testMode = true;
  async priceId(k: string) {
    return `price_${k}`;
  }
  async request(_m: string, path: string) {
    if (path === "/v1/customers") return { id: `cus_S${this.tag}${++this.n}` };
    if (path === "/v1/checkout/sessions") return { url: "https://checkout.stripe.test/s" };
    if (path.startsWith("/v1/subscriptions/")) return this.subs.get(decodeURIComponent(path.split("/").pop()!));
    return {};
  }
}
const sub = (id: string, customer: string, status: string, lookup: string) => ({
  id,
  customer,
  status,
  cancel_at_period_end: false,
  items: { data: [{ id: "si_base", quantity: 1, current_period_end: 1_830_000_000, price: { lookup_key: lookup } }] },
});

let db: TestDb;
const S = (s: FakeStripe) => s as unknown as Stripe;
const APP = "https://app.example.test";

beforeAll(async () => {
  db = await testDatabase();
}, 60_000);
afterAll(async () => {
  await db?.close();
});

const all = (m: Mail) => `${m.subject}\n${m.text}\n${m.html ?? ""}`;

describe("internal signup alert content", () => {
  const d = { name: "Pat <Lee>", email: "pat@example.test", postalCode: "64111", plan: "business_multi", interval: "year", mode: "business", at: AT };

  it("names the person, email, ZIP, plan, billing, workspace and Central Time", () => {
    const m = signupAlertMail(d, "alerts@example.test");
    expect(m.to).toBe("alerts@example.test");
    expect(m.subject).toBe("New Living Budget signup: Pat <Lee>");
    for (const part of [m.text, m.html!]) {
      expect(part).toContain("pat@example.test");
      expect(part).toContain("64111");
      expect(part).toContain("Business Multi-Entity");
      expect(part).toContain("Yearly");
      expect(part).toContain("Business");
      expect(part).toContain("Dec 19, 2026");
      expect(part).toContain("CST");
      expect(part).toContain("Central Time");
    }
    expect(m.text).toContain("Name: Pat <Lee>");
    expect(m.html).toContain("Pat &lt;Lee&gt;");
    expect(all(m)).not.toMatch(DASHES);
  });

  it("maps every plan and says Not provided or Not chosen for blanks", () => {
    expect(signupAlertMail({ ...d, plan: "personal_paid", interval: "month", mode: "personal" }).text).toMatch(/Plan: Personal\nBilling: Monthly\nWorkspace: Personal/);
    expect(signupAlertMail({ ...d, plan: "business_paid" }).text).toContain("Plan: Business Single Entity");
    const blank = signupAlertMail({ ...d, name: "  ", postalCode: null, plan: null, interval: null, mode: null }).text;
    expect(blank).toContain("Name: Not provided");
    expect(blank).toContain("ZIP or postal code: Not provided");
    expect(blank).toContain("Plan: Not chosen");
    expect(blank).toContain("Billing: Not chosen");
    expect(blank).toContain("Workspace: Not chosen");
  });

  it("goes to support@livingbudget.com unless SIGNUP_NOTIFY_EMAIL is set", () => {
    expect(signupAlertMail(d, undefined).to).toBe("support@livingbudget.com");
    vi.stubEnv("SIGNUP_NOTIFY_EMAIL", "");
    expect(signupAlertMail(d).to).toBe("support@livingbudget.com");
    vi.stubEnv("SIGNUP_NOTIFY_EMAIL", "team@livingbudget.com");
    expect(signupAlertMail(d).to).toBe("team@livingbudget.com");
    vi.unstubAllEnvs();
  });

  it("shows daylight time in summer", () => {
    expect(centralTime(new Date("2026-07-04T18:00:00Z"))).toContain("CDT");
  });

  it("labels a finished trial checkout", () => {
    const m = trialCheckoutAlertMail({ ...d, plan: "personal_paid", interval: "month", mode: "personal", trial: true });
    expect(m.subject).toBe("Living Budget trial started: Pat <Lee>");
    expect(m.text).toContain("A 30-day free trial started on Living Budget.");
    expect(m.text).toContain("Plan: Personal");
    expect(m.to).toBe("support@livingbudget.com");
  });
});

describe("welcome email content", () => {
  it("has the button to https://livingbudget.com/app, the trial and the support promise", () => {
    const m = welcomeMail("pat@example.test", { name: "Pat", trialActive: true });
    expect(m.to).toBe("pat@example.test");
    expect(m.subject).toBe("Welcome to Living Budget");
    expect(m.text).toContain("Hi Pat,");
    expect(m.text).toContain("Your 30-day free trial is active.");
    expect(m.text).toContain("https://livingbudget.com/app");
    expect(m.html).toContain('href="https://livingbudget.com/app"');
    expect(m.html).toContain("background:#c93426;color:#ffffff");
    expect(m.html).toContain("border-radius");
    for (const part of [m.text, m.html!]) {
      expect(part).toContain("A real person replies within one business day");
      expect(part).toContain("support@livingbudget.com");
      expect(part).not.toMatch(/werks/i);
      expect(part).not.toMatch(DASHES);
      expect(part).not.toMatch(/usage is measured|anonymous/i);
    }
    expect(m.subject).not.toMatch(DASHES);
  });

  it("keeps body text at 16px or larger", () => {
    const html = welcomeMail("pat@example.test", { name: null, trialActive: true }).html!;
    const sizes = [...html.matchAll(/font-size:\s*(\d+)px/g)].map((x) => Number(x[1]));
    expect(sizes.length).toBeGreaterThan(3);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
    expect(html).toMatch(/^<div style="[^"]*font-size:16px/);
  });

  it("does not claim the trial is active before checkout", () => {
    const m = welcomeMail("pat@example.test", { name: null, trialActive: false });
    expect(m.text).toContain("Hi,");
    expect(m.text).not.toContain("trial is active");
    expect(m.text).toContain("30-day free trial starts at checkout");
  });

  it("tells someone on Free that no card is needed and says nothing about a trial", () => {
    const m = welcomeMail("pat@example.test", { name: null, trialActive: false, free: true });
    expect(m.text).toContain("Your Free plan is ready, with no card needed.");
    expect(m.text).not.toContain("trial");
  });
});

describe("signup emails with the database", () => {
  it("alerts on a new signup that goes to checkout, and welcomes once the trial starts", async () => {
    const mail = new NoMailer(true);
    const user = (await signUp(db.app, { email: "new1@example.test", name: "Pat Lee", password: "a long test password" }))!;
    await notifyNewSignup(db.app, mail, {
      userId: user,
      email: "new1@example.test",
      name: "Pat Lee",
      postalCode: "64111",
      plan: "personal_paid",
      interval: "month",
      mode: "personal",
      goesToCheckout: true,
      at: AT,
    });
    expect(mail.outbox.map((m) => m.to)).toEqual(["support@livingbudget.com"]);
    expect(mail.outbox[0]!.text).toContain("ZIP or postal code: 64111");

    const home = await createTenant(db.app, user, { mode: "personal", name: "Home", acceptTerms: true, postalCode: "64111" });
    const stripe = new FakeStripe();
    await startCheckout(db.app, { userId: user, tenantId: home }, S(stripe), { plan: "personal_paid", interval: "month", appUrl: APP });
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    const cus = cu!.stripe_customer_id as string;
    stripe.subs.set("sub_a", sub("sub_a", cus, "trialing", "personal_paid_monthly"));
    const ev = { id: "evt_a", type: "checkout.session.completed", data: { object: { subscription: "sub_a", customer: cus } } };

    const outcome = await handleStripeEvent(db.app, S(stripe), ev);
    expect(outcome).toBe("applied");
    await notifyCheckoutCompleted(db.app, mail, ev, outcome, {}, AT);
    expect(mail.outbox.map((m) => [m.to, m.subject])).toEqual([
      ["support@livingbudget.com", "New Living Budget signup: Pat Lee"],
      ["support@livingbudget.com", "Living Budget trial started: Pat Lee"],
      ["new1@example.test", "Welcome to Living Budget"],
    ]);
    const alert = mail.outbox[1]!;
    expect(alert.text).toContain("Name: Pat Lee");
    expect(alert.text).toContain("ZIP or postal code: 64111");
    expect(alert.text).toContain("Plan: Personal");
    expect(alert.text).toContain("Billing: Monthly");
    expect(alert.text).toContain("Workspace: Personal");
    expect(alert.text).toContain("CST (Central Time)");
    expect(mail.outbox[2]!.text).toContain("Your 30-day free trial is active.");

    // Stripe sends the same event again: nothing more goes out.
    const again = await handleStripeEvent(db.app, S(stripe), ev);
    expect(again).toBe("duplicate");
    await notifyCheckoutCompleted(db.app, mail, ev, again);
    // A later subscription update is not a checkout.
    await notifyCheckoutCompleted(db.app, mail, { ...ev, type: "customer.subscription.updated" }, "applied");
    expect(mail.outbox.length).toBe(3);
  });

  it("welcomes a new signup with no checkout right away, and not again at a later checkout", async () => {
    const mail = new NoMailer(true);
    const user = (await signUp(db.app, { email: "new2@example.test", name: null, password: "a long test password" }))!;
    const s = { userId: user, email: "new2@example.test", name: null, postalCode: "", plan: null, interval: null, mode: null, goesToCheckout: false };
    await notifyNewSignup(db.app, mail, s);
    await notifyNewSignup(db.app, mail, s);
    expect(mail.outbox.map((m) => m.subject)).toEqual(["New Living Budget signup: new2@example.test", "Welcome to Living Budget", "New Living Budget signup: new2@example.test"]);
    expect(mail.outbox[0]!.text).toContain("ZIP or postal code: Not provided");
    expect(mail.outbox[1]!.text).toContain("30-day free trial starts at checkout");

    const shop = await createTenant(db.app, user, { mode: "business", name: "Shop", acceptTerms: true });
    const stripe = new FakeStripe();
    await startCheckout(db.app, { userId: user, tenantId: shop }, S(stripe), { plan: "business_multi", interval: "year", appUrl: APP });
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${shop}`;
    const cus = cu!.stripe_customer_id as string;
    stripe.subs.set("sub_b", sub("sub_b", cus, "trialing", "business_multi_annual"));
    const ev = { id: "evt_b", type: "checkout.session.completed", data: { object: { subscription: "sub_b", customer: cus } } };
    await notifyCheckoutCompleted(db.app, mail, ev, await handleStripeEvent(db.app, S(stripe), ev));
    expect(mail.outbox.map((m) => m.subject).slice(3)).toEqual(["Living Budget trial started: new2@example.test"]);
    expect(mail.outbox[3]!.text).toContain("Plan: Business Multi-Entity");
    expect(mail.outbox[3]!.text).toContain("Billing: Yearly");
    expect(mail.outbox[3]!.text).toContain("Workspace: Business");
  });

  it("sends nothing for the WordPress Pro plugin checkout", async () => {
    const mail = new NoMailer(true);
    const user = (await signUp(db.app, { email: "plug@example.test", name: "Plug", password: "a long test password" }))!;
    const shop = await createTenant(db.app, user, { mode: "business", name: "Plugin shop", acceptTerms: true });
    const stripe = new FakeStripe();
    const cus = `cus_plugin${randomBytes(4).toString("hex")}`;
    await db.owner`INSERT INTO billing_customers (tenant_id, stripe_customer_id) VALUES (${shop}, ${cus})`;
    stripe.subs.set("sub_p", { ...sub("sub_p", cus, "trialing", "plugin_pro_annual"), items: { data: [{ id: "si", quantity: 2, current_period_end: 1_830_000_000, price: { lookup_key: "plugin_pro_annual" } }] } });
    const ev = { id: "evt_p", type: "checkout.session.completed", data: { object: { subscription: "sub_p", customer: cus } } };
    const outcome = await handleStripeEvent(db.app, S(stripe), ev);
    expect(outcome).toBe("applied");
    await notifyCheckoutCompleted(db.app, mail, ev, outcome);
    expect(mail.outbox).toEqual([]);
  });

  it("never throws when mail fails, for signup or for checkout", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const user = (await signUp(db.app, { email: "broken@example.test", name: "Bo", password: "a long test password" }))!;
    await expect(
      notifyNewSignup(db.app, new BrokenMailer(), { userId: user, email: "broken@example.test", name: "Bo", postalCode: "64111", plan: null, interval: null, mode: null, goesToCheckout: false }),
    ).resolves.toBeUndefined();
    const home = await createTenant(db.app, user, { mode: "personal", name: "Home", acceptTerms: true });
    const stripe = new FakeStripe();
    await startCheckout(db.app, { userId: user, tenantId: home }, S(stripe), { plan: "personal_paid", interval: "year", appUrl: APP });
    const [cu] = await db.owner`SELECT stripe_customer_id FROM billing_customers WHERE tenant_id = ${home}`;
    const cus = cu!.stripe_customer_id as string;
    stripe.subs.set("sub_c", sub("sub_c", cus, "trialing", "personal_paid_annual"));
    const ev = { id: "evt_c", type: "checkout.session.completed", data: { object: { subscription: "sub_c", customer: cus } } };
    const outcome = await handleStripeEvent(db.app, S(stripe), ev);
    expect(outcome).toBe("applied");
    await expect(notifyCheckoutCompleted(db.app, new BrokenMailer(), ev, outcome)).resolves.toBeUndefined();
    // A closed database is survived too.
    await expect(notifyCheckoutCompleted(db.app, new BrokenMailer(), { ...ev, data: { object: { customer: 42 } } }, outcome)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("keeps the app from reading other logins directly", async () => {
    await expect(db.app`SELECT * FROM welcome_emails`).rejects.toThrow();
  });
});
