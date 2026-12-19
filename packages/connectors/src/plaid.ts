import { createHash, createPublicKey, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";

// Plaid over its REST API with fetch (no SDK), so tests can hand in a fake fetch. Only the
// Transactions product is asked for, which is read only at the bank.

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export type PlaidEnv = "sandbox" | "production";

export interface PlaidConfig {
  clientId: string;
  secret: string;
  env: PlaidEnv;
  fetch?: Fetch;
}

export class PlaidError extends Error {
  constructor(
    readonly code: string,
    readonly type: string,
    readonly status: number,
  ) {
    super(`Plaid ${type} ${code}`);
  }
}

export interface PlaidAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string;
  subtype?: string | null;
}

export interface PlaidTransaction {
  transaction_id: string;
  account_id: string;
  amount: number;
  iso_currency_code?: string | null;
  date: string;
  name?: string | null;
  merchant_name?: string | null;
  pending: boolean;
  personal_finance_category?: { primary?: string; detailed?: string } | null;
}

export interface SyncPage {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string; account_id?: string }[];
  next_cursor: string;
  has_more: boolean;
}

export class Plaid {
  private readonly base: string;
  private readonly f: Fetch;
  constructor(private readonly cfg: PlaidConfig) {
    this.base = cfg.env === "production" ? "https://production.plaid.com" : "https://sandbox.plaid.com";
    this.f = cfg.fetch ?? (globalThis.fetch as unknown as Fetch);
  }

  get env(): PlaidEnv {
    return this.cfg.env;
  }

  private async call<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const res = await this.f(this.base + path, {
      method: "POST",
      headers: { "content-type": "application/json", "plaid-version": "2020-09-14" },
      body: JSON.stringify({ client_id: this.cfg.clientId, secret: this.cfg.secret, ...body }),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new PlaidError(String(data.error_code ?? "UNKNOWN"), String(data.error_type ?? "API_ERROR"), res.status);
    return data as T;
  }

  /** A Link token. With an access token it opens update mode, to fix a broken sign in. */
  async linkToken(input: { clientUserId: string; webhook?: string; accessToken?: string; redirectUri?: string }): Promise<string> {
    const body: Record<string, unknown> = {
      client_name: "Living Budget",
      language: "en",
      country_codes: ["US"],
      user: { client_user_id: input.clientUserId },
    };
    if (input.webhook) body.webhook = input.webhook;
    if (input.redirectUri) body.redirect_uri = input.redirectUri;
    if (input.accessToken) body.access_token = input.accessToken;
    else {
      body.products = ["transactions"];
      // A year of history for the first checkup's baseline.
      body.transactions = { days_requested: 365 };
    }
    const r = await this.call<{ link_token: string }>("/link/token/create", body);
    return r.link_token;
  }

  async exchange(publicToken: string): Promise<{ accessToken: string; itemId: string }> {
    const r = await this.call<{ access_token: string; item_id: string }>("/item/public_token/exchange", { public_token: publicToken });
    return { accessToken: r.access_token, itemId: r.item_id };
  }

  async accounts(accessToken: string): Promise<{ accounts: PlaidAccount[]; institutionId: string | null }> {
    const r = await this.call<{ accounts: PlaidAccount[]; item: { institution_id?: string | null } }>("/accounts/get", { access_token: accessToken });
    return { accounts: r.accounts, institutionId: r.item?.institution_id ?? null };
  }

  async institutionName(institutionId: string): Promise<string | null> {
    try {
      const r = await this.call<{ institution: { name: string } }>("/institutions/get_by_id", { institution_id: institutionId, country_codes: ["US"] });
      return r.institution.name;
    } catch {
      return null;
    }
  }

  async syncPage(accessToken: string, cursor: string | null): Promise<SyncPage> {
    const body: Record<string, unknown> = { access_token: accessToken, count: 500 };
    if (cursor) body.cursor = cursor;
    return this.call<SyncPage>("/transactions/sync", body);
  }

  async removeItem(accessToken: string): Promise<void> {
    await this.call("/item/remove", { access_token: accessToken });
  }

  async verificationKey(keyId: string): Promise<JsonWebKey & { expired_at?: number | null }> {
    const r = await this.call<{ key: JsonWebKey & { expired_at?: number | null } }>("/webhook_verification_key/get", { key_id: keyId });
    return r.key;
  }
}

export function plaidFromEnv(env: Record<string, string | undefined> = process.env, f?: Fetch): Plaid | null {
  const clientId = env.PLAID_CLIENT_ID;
  const secret = env.PLAID_SECRET;
  if (!clientId || !secret) return null;
  const e = env.PLAID_ENV === "production" ? "production" : "sandbox";
  return new Plaid({ clientId, secret, env: e, fetch: f });
}

/**
 * Pull every page of changes since a cursor. Plaid asks for a restart from the first cursor
 * when the data moved while paging. Pages are capped so one bad item cannot loop forever.
 */
export async function pullChanges(plaid: Pick<Plaid, "syncPage">, accessToken: string, cursor: string | null, maxPages = 50) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const out = { added: [] as PlaidTransaction[], modified: [] as PlaidTransaction[], removed: [] as string[], cursor };
    let next = cursor;
    let restart = false;
    for (let page = 0; page < maxPages; page++) {
      let p: SyncPage;
      try {
        p = await plaid.syncPage(accessToken, next);
      } catch (e) {
        if (e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION") {
          restart = true;
          break;
        }
        throw e;
      }
      out.added.push(...p.added);
      out.modified.push(...p.modified);
      out.removed.push(...p.removed.map((r) => r.transaction_id));
      next = p.next_cursor;
      out.cursor = next;
      if (!p.has_more) return out;
    }
    if (!restart) return out;
  }
  throw new PlaidError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION", "TRANSACTIONS_ERROR", 400);
}

/** Plaid amounts are positive for money out. Ours are income positive, spending negative, in cents. */
export function plaidAmountCents(amount: number): bigint {
  if (!Number.isFinite(amount)) throw new Error("bad amount");
  const s = Math.abs(amount).toFixed(2);
  const cents = BigInt(s.replace(".", ""));
  return amount > 0 ? -cents : cents;
}

/**
 * A payment received on a credit card, by Plaid's own label: the card payment category, or an
 * inbound transfer. Gap default: only money coming in to a card account counts; refunds keep
 * their merchant's category in Plaid, so they are not caught here.
 */
export function isCardPaymentIn(t: Pick<PlaidTransaction, "amount" | "personal_finance_category">, ourType: string): boolean {
  if (ourType !== "credit_card" || !(t.amount < 0)) return false;
  const pfc = t.personal_finance_category;
  if (!pfc) return false;
  return pfc.detailed === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" || pfc.primary === "TRANSFER_IN";
}

/** Our account type for a Plaid type and subtype. */
export function accountTypeOf(type: string, subtype?: string | null): "checking" | "savings" | "credit_card" | "loan" | "investment" | "other" {
  if (type === "credit") return "credit_card";
  if (type === "loan") return "loan";
  if (type === "investment" || type === "brokerage") return "investment";
  if (type === "depository") return subtype === "savings" || subtype === "money market" || subtype === "cd" ? "savings" : "checking";
  return "other";
}

const b64json = (s: string): Record<string, unknown> => JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as Record<string, unknown>;

/**
 * Check a Plaid webhook: the Plaid-Verification header is an ES256 token signed by a key Plaid
 * names, issued within five minutes, over the SHA-256 of the exact body.
 */
export async function verifyPlaidWebhook(
  body: string,
  token: string | null,
  keyOf: (kid: string) => Promise<(JsonWebKey & { expired_at?: number | null }) | null>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = b64json(parts[0]!);
    claims = b64json(parts[1]!);
  } catch {
    return false;
  }
  if (header.alg !== "ES256" || typeof header.kid !== "string") return false;
  const jwk = await keyOf(header.kid);
  if (!jwk || (jwk.expired_at != null && jwk.expired_at <= nowSeconds)) return false;
  let ok = false;
  try {
    const { expired_at: _e, ...pub } = jwk as JsonWebKey & { expired_at?: unknown; created_at?: unknown };
    delete (pub as Record<string, unknown>).created_at;
    const key = createPublicKey({ key: pub as JsonWebKey, format: "jwk" });
    ok = verify("sha256", Buffer.from(`${parts[0]}.${parts[1]}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(parts[2]!, "base64url"));
  } catch {
    return false;
  }
  if (!ok) return false;
  const iat = Number(claims.iat);
  if (!Number.isFinite(iat) || nowSeconds - iat > 300 || iat - nowSeconds > 60) return false;
  const want = String(claims.request_body_sha256 ?? "");
  const got = createHash("sha256").update(body, "utf8").digest("hex");
  return want.length === got.length && timingSafeEqual(Buffer.from(want), Buffer.from(got));
}
