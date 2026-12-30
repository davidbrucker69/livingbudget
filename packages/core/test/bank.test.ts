import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import { PlaidError, type Plaid, type PlaidTransaction, type SyncPage } from "@livingbudget/connectors";
import {
  bankLinks,
  bankLinkToken,
  bankSyncTick,
  callerIn,
  createTenant,
  handlePlaidWebhook,
  LbError,
  linkBank,
  linkedAccountCount,
  setAccountSync,
  requireManualBankSync,
  signUp,
  syncConnection,
  unlinkBank,
  type BankDeps,
} from "../src/index.js";

// Bank sync with a made up Plaid: sealed tokens, first pull, changes, removals, pending left
// out, plan gating, relink, webhooks, and that unlinking keeps every transaction.

const SEAL = "ab".repeat(32);

class FakePlaid {
  pages: SyncPage[] = [];
  error: PlaidError | null = null;
  removed: string[] = [];
  tokens: string[] = [];
  async linkToken(i: { clientUserId: string; accessToken?: string }) {
    this.tokens.push(i.accessToken ?? "new");
    return `link-sandbox-${i.clientUserId.slice(0, 8)}`;
  }
  async exchange(pt: string) {
    return { accessToken: `access-sandbox-${pt.slice(-4)}`, itemId: `item-${pt.slice(-4)}` };
  }
  async accounts() {
    return {
      institutionId: "ins_1",
      accounts: [
        { account_id: "pa-chk", name: "Everyday Checking", mask: "1111", type: "depository", subtype: "checking" },
        { account_id: "pa-sav", name: "Savings", mask: "2222", type: "depository", subtype: "savings" },
        { account_id: "pa-cc", name: "Rewards Card", mask: "3333", type: "credit", subtype: "credit card" },
      ],
    };
  }
  async institutionName() {
    return "First Test Bank";
  }
  async syncPage(_tok: string, _cursor: string | null): Promise<SyncPage> {
    if (this.error) throw this.error;
    return this.pages.shift() ?? { added: [], modified: [], removed: [], next_cursor: _cursor ?? "c0", has_more: false };
  }
  async removeItem(tok: string) {
    this.removed.push(tok);
  }
}

const tx = (id: string, account: string, amount: number, date: string, name: string, pending = false): PlaidTransaction => ({
  transaction_id: id,
  account_id: account,
  amount,
  date,
  name,
  merchant_name: name,
  pending,
  iso_currency_code: "USD",
});

let db: TestDb;
let owner: string, paid: string, free: string;
let plaid: FakePlaid;
let deps: BankDeps;

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "bank@example.test", name: null, password: "a long test password" }))!;
  paid = await createTenant(db.app, owner, { mode: "personal", name: "Paid", acceptTerms: true });
  free = await createTenant(db.app, owner, { mode: "personal", name: "Free", acceptTerms: true });
  await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${paid}`;
  plaid = new FakePlaid();
  deps = { plaid: plaid as unknown as Plaid, sealKey: SEAL, webhookUrl: "https://app.example.test/api/webhooks/plaid" };
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("bank linking", () => {
  let connectionId = "";

  it("is not offered on Free", async () => {
    let code = "none";
    try {
      await bankLinkToken(db.app, { userId: owner, tenantId: free }, deps);
    } catch (e) {
      code = (e as LbError).code;
    }
    expect(code).toBe("NOT_FOUND");
  });

  it("links a bank, seals the token and pulls the first history", async () => {
    expect(await bankLinkToken(db.app, { userId: owner, tenantId: paid }, deps)).toMatch(/^link-sandbox-/);
    plaid.pages = [
      {
        added: [
          tx("t1", "pa-chk", 54.21, "2027-01-03", "Corner Market"),
          tx("t2", "pa-chk", -2500, "2027-01-01", "Payroll Inc"),
          tx("t3", "pa-cc", 12.5, "2027-01-04", "Coffee Spot", true),
          tx("t4", "pa-chk", 300, "2027-01-05", "Card Payment"),
          tx("t5", "pa-cc", -300, "2027-01-06", "Payment Thank You"),
        ],
        modified: [],
        removed: [],
        next_cursor: "c1",
        has_more: false,
      },
    ];
    const r = await linkBank(db.app, { userId: owner, tenantId: paid }, deps, "public-sandbox-0000-aaaa");
    connectionId = r.connectionId;
    expect(r.accounts).toBe(3);
    expect(r.added).toBe(4);
    expect(r.skipped).toBe(1); // the pending one

    const [cn] = await db.owner`SELECT sealed_token, sync_cursor, institution FROM connections WHERE id = ${connectionId}`;
    expect(cn!.sealed_token).toMatch(/^v1\./);
    expect(cn!.sealed_token).not.toContain("access-sandbox");
    expect(cn!.sync_cursor).toBe("c1");
    expect(cn!.institution).toBe("First Test Bank");

    const rows = await db.owner`SELECT source_ref, amount_cents, transfer FROM transactions WHERE tenant_id = ${paid} ORDER BY source_ref`;
    expect(rows.map((x) => [x.source_ref, x.amount_cents])).toEqual([
      ["t1", -5421n],
      ["t2", 250000n],
      ["t4", -30000n],
      ["t5", 30000n],
    ]);
    // A card payment from checking and its credit on the card are a transfer, not spending.
    expect(rows.filter((x) => x.transfer).map((x) => x.source_ref)).toEqual(["t4", "t5"]);

    const links = await withTenant(db.app, { tenantId: paid, userId: owner }, (t) => bankLinks(t));
    expect(links[0]!.accounts.map((a) => a.type).sort()).toEqual(["checking", "credit_card", "savings"]);
    expect(JSON.stringify(links)).not.toContain("access-sandbox");
  });

  it("applies changes and removals, once", async () => {
    plaid.pages = [{ added: [tx("t1", "pa-chk", 54.21, "2027-01-03", "Corner Market")], modified: [tx("t2", "pa-chk", -2600, "2027-01-01", "Payroll Inc")], removed: [{ transaction_id: "t1" }], next_cursor: "c2", has_more: false }];
    const r = await syncConnection(db.app, paid, connectionId, deps);
    expect(r).toMatchObject({ added: 0, updated: 1, removed: 1 });
    const rows = await db.owner`SELECT source_ref, amount_cents FROM transactions WHERE tenant_id = ${paid} ORDER BY source_ref`;
    expect(rows.map((x) => x.source_ref)).toEqual(["t2", "t4", "t5"]);
    expect(rows[0]!.amount_cents).toBe(260000n);
  });

  it("keeps a card payment out of the budget even before the paying side arrives", async () => {
    const pfc = (primary: string, detailed: string) => ({ personal_finance_category: { primary, detailed } });
    plaid.pages = [
      {
        added: [
          { ...tx("p1", "pa-cc", -120, "2027-01-07", "Payment Thank You"), ...pfc("LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT") },
          { ...tx("p2", "pa-cc", -15, "2027-01-07", "Shoe Store"), ...pfc("GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_SHOES") },
        ],
        modified: [],
        removed: [],
        next_cursor: "c2a",
        has_more: false,
      },
    ];
    await syncConnection(db.app, paid, connectionId, deps);
    const row = async (ref: string) => (await db.owner`SELECT transfer, unpaired_card_payment FROM transactions WHERE tenant_id = ${paid} AND source_ref = ${ref}`)[0]!;
    expect(await row("p1")).toMatchObject({ transfer: true, unpaired_card_payment: true });
    // A refund keeps its merchant's category in Plaid and still counts.
    expect(await row("p2")).toMatchObject({ transfer: false, unpaired_card_payment: false });

    // The checking side comes a day later and pairs with it, so neither side counts.
    plaid.pages = [
      { added: [{ ...tx("p3", "pa-chk", 120, "2027-01-08", "Card Autopay"), ...pfc("LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT") }], modified: [], removed: [], next_cursor: "c2b", has_more: false },
    ];
    await syncConnection(db.app, paid, connectionId, deps);
    expect(await row("p3")).toMatchObject({ transfer: true, unpaired_card_payment: false });
    expect(await row("p1")).toMatchObject({ transfer: true, unpaired_card_payment: false });
  });

  it("skips accounts the person turned off and counts only the rest", async () => {
    const [sav] = await db.owner`SELECT id FROM accounts WHERE tenant_id = ${paid} AND provider_account_id = 'pa-sav'`;
    await withTenant(db.app, { tenantId: paid, userId: owner }, async (t) => {
      expect(await linkedAccountCount(t)).toBe(3);
      await setAccountSync(t, await callerIn(t, owner, paid), sav!.id as string, false);
      expect(await linkedAccountCount(t)).toBe(2);
    });
    plaid.pages = [{ added: [tx("s1", "pa-sav", -10, "2027-01-07", "Interest")], modified: [], removed: [], next_cursor: "c3", has_more: false }];
    const r = await syncConnection(db.app, paid, connectionId, deps);
    expect(r.added).toBe(0);
    expect(r.skipped).toBe(1);
  });

  it("pauses on a downgrade without losing its place", async () => {
    await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${paid}`;
    const r = await syncConnection(db.app, paid, connectionId, deps);
    expect(r.status).toBe("paused");
    const [cn] = await db.owner`SELECT sync_cursor FROM connections WHERE id = ${connectionId}`;
    expect(cn!.sync_cursor).toBe("c3");
    await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${paid}`;
  });

  it("saves nothing if the paid plan ends while Plaid is answering", async () => {
    const original = plaid.syncPage;
    const before = await db.owner`SELECT count(*)::int AS n FROM transactions WHERE tenant_id = ${paid}`;
    try {
      plaid.syncPage = async () => {
        await db.owner`UPDATE entitlements SET plan = 'free' WHERE tenant_id = ${paid}`;
        return { added: [tx("ended-1", "pa-chk", -12, "2027-01-08", "Late purchase")], modified: [], removed: [], next_cursor: "c-ended", has_more: false };
      };
      const r = await syncConnection(db.app, paid, connectionId, deps);
      expect(r.status).toBe("paused");
      expect(r.added).toBe(0);
      const [cn] = await db.owner`SELECT item_id, sync_cursor, status, sealed_token FROM connections WHERE id = ${connectionId}`;
      expect(cn!.sync_cursor).toBe("c3");
      expect(cn!.status).toBe("active");
      expect(cn!.sealed_token).toBeTruthy();
      const after = await db.owner`SELECT count(*)::int AS n FROM transactions WHERE tenant_id = ${paid}`;
      expect(after[0]!.n).toBe(before[0]!.n);

      // Scheduled sync and webhooks do not pull anything while the plan is over.
      let pulls = 0;
      plaid.syncPage = async () => {
        pulls += 1;
        return { added: [], modified: [], removed: [], next_cursor: "c3", has_more: false };
      };
      await handlePlaidWebhook(db.app, deps, { webhook_type: "TRANSACTIONS", webhook_code: "SYNC_UPDATES_AVAILABLE", item_id: cn!.item_id as string });
      await bankSyncTick(db.app, deps, new Date(Date.now() + 7 * 3600_000));
      expect(pulls).toBe(0);
    } finally {
      plaid.syncPage = original;
      await db.owner`UPDATE entitlements SET plan = 'personal_paid' WHERE tenant_id = ${paid}`;
    }
  });

  it("marks a broken sign in, offers update mode, and a webhook does the same", async () => {
    plaid.error = new PlaidError("ITEM_LOGIN_REQUIRED", "ITEM_ERROR", 400);
    const r = await syncConnection(db.app, paid, connectionId, deps);
    expect(r.status).toBe("needs_relink");
    plaid.error = null;
    await bankLinkToken(db.app, { userId: owner, tenantId: paid }, deps, connectionId);
    expect(plaid.tokens.at(-1)).toBe("access-sandbox-aaaa");
    const seen: Array<string | undefined> = [];
    const original = plaid.linkToken.bind(plaid);
    plaid.linkToken = async (i: { clientUserId: string; accessToken?: string; redirectUri?: string }) => {
      seen.push(i.redirectUri);
      return original(i);
    };
    try {
      const redirectDeps = { ...deps, redirectUri: "https://livingbudget.com/plaid/oauth-return" };
      await bankLinkToken(db.app, { userId: owner, tenantId: paid }, redirectDeps);
      await bankLinkToken(db.app, { userId: owner, tenantId: paid }, redirectDeps, connectionId);
      await bankLinkToken(db.app, { userId: owner, tenantId: paid }, deps);
    } finally {
      plaid.linkToken = original;
    }
    expect(seen).toEqual(["https://livingbudget.com/plaid/oauth-return", "https://livingbudget.com/plaid/oauth-return", undefined]);

    await db.owner`UPDATE connections SET status = 'active' WHERE id = ${connectionId}`;
    expect(await handlePlaidWebhook(db.app, deps, { webhook_type: "ITEM", webhook_code: "ERROR", item_id: "item-aaaa", error: { error_code: "ITEM_LOGIN_REQUIRED" } })).toBe("relink");
    expect(await handlePlaidWebhook(db.app, deps, { webhook_type: "ITEM", webhook_code: "ERROR", item_id: "item-none", error: { error_code: "ITEM_LOGIN_REQUIRED" } })).toBe("ignored");
    await db.owner`UPDATE connections SET status = 'active' WHERE id = ${connectionId}`;
    plaid.pages = [{ added: [tx("t6", "pa-chk", 20, "2027-01-08", "Gas Station")], modified: [], removed: [], next_cursor: "c4", has_more: false }];
    expect(await handlePlaidWebhook(db.app, deps, { webhook_type: "TRANSACTIONS", webhook_code: "SYNC_UPDATES_AVAILABLE", item_id: "item-aaaa" })).toBe("synced");
    const [n] = await db.owner`SELECT count(*)::int AS n FROM transactions WHERE tenant_id = ${paid} AND source_ref = 't6'`;
    expect(n!.n).toBe(1);
  });

  it("the background tick leaves fresh links alone", async () => {
    expect(await bankSyncTick(db.app, deps)).toEqual({ synced: 0, failed: 0 });
    expect(await bankSyncTick(db.app, deps, new Date(Date.now() + 7 * 3600_000))).toEqual({ synced: 1, failed: 0 });
  });

  it("another tenant cannot see or sync the link", async () => {
    const links = await withTenant(db.app, { tenantId: free, userId: owner }, (t) => bankLinks(t));
    expect(links).toEqual([]);
    await expect(syncConnection(db.app, free, connectionId, deps)).rejects.toBeInstanceOf(LbError);
  });

  it("unlinks: Plaid forgets the item, the token is dropped, transactions stay", async () => {
    await unlinkBank(db.app, { userId: owner, tenantId: paid }, deps, connectionId);
    expect(plaid.removed).toEqual(["access-sandbox-aaaa"]);
    const [cn] = await db.owner`SELECT status, sealed_token FROM connections WHERE id = ${connectionId}`;
    expect(cn).toMatchObject({ status: "removed", sealed_token: null });
    const [n] = await db.owner`SELECT count(*)::int AS n FROM transactions WHERE tenant_id = ${paid}`;
    expect(n!.n).toBe(7);
    await withTenant(db.app, { tenantId: paid, userId: owner }, async (t) => expect(await linkedAccountCount(t)).toBe(0));
  });
});

describe("manual bank sync role", () => {
  it("lets owners and editors sync, and refuses contributors and viewers", async () => {
    const editor = (await signUp(db.app, { email: "editor-bank@example.test", name: null, password: "a long test password" }))!;
    const contrib = (await signUp(db.app, { email: "contrib-bank@example.test", name: null, password: "a long test password" }))!;
    const viewer = (await signUp(db.app, { email: "viewer-bank@example.test", name: null, password: "a long test password" }))!;
    await db.owner`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES
      (${editor}, ${paid}, 'editor'), (${contrib}, ${paid}, 'contributor'), (${viewer}, ${paid}, 'viewer')`;
    await withTenant(db.app, { tenantId: paid, userId: owner }, async (tx) => requireManualBankSync(await callerIn(tx, owner, paid)));
    await withTenant(db.app, { tenantId: paid, userId: editor }, async (tx) => requireManualBankSync(await callerIn(tx, editor, paid)));
    await expect(withTenant(db.app, { tenantId: paid, userId: contrib }, async (tx) => requireManualBankSync(await callerIn(tx, contrib, paid)))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(withTenant(db.app, { tenantId: paid, userId: viewer }, async (tx) => requireManualBankSync(await callerIn(tx, viewer, paid)))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
