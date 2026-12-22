import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant, type Tx } from "@livingbudget/db";
import { testDatabase, type TestDb } from "@livingbudget/db/testing";
import {
  acceptProposal,
  activateBudget,
  asAssistant,
  callerIn,
  confirmDecisionLink,
  confirmImport,
  createAuthorizationCode,
  createTenant,
  exchangeAuthorizationCode,
  LbError,
  openDecisionLink,
  parseScopes,
  pkceChallenge,
  previewFile,
  redirectUriOk,
  refreshAssistantTokens,
  registerClient,
  resolveClient,
  revokeAssistantConnection,
  signUp,
  verifyAssistantToken,
  type AssistantScope,
  type Caller,
} from "@livingbudget/core";
import { authInfoFor, mcpHandler } from "../src/index.js";

// The assistant connector end to end on a real database: client registration, consent code,
// PKCE token exchange, the MCP tools over HTTP, a decision confirmed by the person, refresh
// rotation and revocation. Names and amounts are made up.

const APP = "https://lb.example.test";
const RESOURCE = `${APP}/api/mcp`;
const REDIRECT = "https://assistant.example.test/callback";
const VERIFIER = "v".repeat(20) + "-verifier-made-up-for-tests-0123456789";

let db: TestDb;
let owner: string, viewer: string, tenant: string, budget: string;
let clientId: string;

const asPerson = <T>(userId: string, work: (tx: Tx, c: Caller) => Promise<T>) =>
  withTenant(db.app, { tenantId: tenant, userId }, async (tx) => work(tx, await callerIn(tx, userId, tenant)));

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    return e instanceof LbError ? e.code : `other: ${(e as Error).message}`;
  }
}

async function connect(userId: string, scopes: AssistantScope[] = parseScopes(null)) {
  const c = await createAuthorizationCode(db.app, userId, {
    clientId,
    tenantId: tenant,
    redirectUri: REDIRECT,
    codeChallenge: pkceChallenge(VERIFIER),
    scopes,
    resource: RESOURCE,
  });
  const t = await exchangeAuthorizationCode(db.app, { code: c, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER, resource: RESOURCE });
  expect(t).not.toBeNull();
  return t!;
}

const handler = () => mcpHandler({ sql: db.app, appUrl: APP, today: () => "2026-12-15" });

let rpcId = 0;
type ToolResult = { isError?: boolean; content: { text: string }[]; structuredContent?: Record<string, any>; unauthorized?: true };

/** One tools/call the way a 2025-era client sends it (stateless serving). */
async function call(accessToken: string, tool: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  const auth = await verifyAssistantToken(db.app, accessToken);
  if (!auth) return { unauthorized: true, content: [] };
  const req = new Request(RESOURCE, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  const res = await handler().fetch(req, { authInfo: authInfoFor(accessToken, auth, RESOURCE) });
  const text = await res.text();
  const json = JSON.parse(text.startsWith("event:") || text.startsWith("data:") ? text.split("data: ")[1]!.split("\n")[0]! : text);
  if (json.error) throw new Error(JSON.stringify(json.error));
  return json.result as ToolResult;
}

function csv(): Uint8Array {
  const rows = ["Date,Description,Amount"];
  for (const m of ["09", "10", "11"]) {
    rows.push(`${m}/01/2026,ACME PAYROLL,5000.00`);
    rows.push(`${m}/05/2026,KROGER #123,-400.00`);
    rows.push(`${m}/19/2026,KROGER #123,-530.00`);
  }
  return new TextEncoder().encode(rows.join("\n"));
}

beforeAll(async () => {
  db = await testDatabase();
  owner = (await signUp(db.app, { email: "owner@example.test", name: "Made Up", password: "correct horse battery" }))!;
  viewer = (await signUp(db.app, { email: "viewer@example.test", name: "Also Made Up", password: "another long password" }))!;
  tenant = await createTenant(db.app, owner, { mode: "personal", name: "Test Household", acceptTerms: true });
  const ids: Record<string, string> = {};
  await withTenant(db.app, { tenantId: tenant, userId: owner }, async (tx) => {
    await tx`INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (${viewer}, ${tenant}, 'viewer')`;
    const [a] = await tx`INSERT INTO accounts (tenant_id, name) VALUES (${tenant}, 'Checking') RETURNING id`;
    ids.account = a!.id as string;
    for (const [name, kind] of [["Salary", "income"], ["Groceries", "variable"]] as const) {
      const [c] = await tx`INSERT INTO categories (tenant_id, name, kind) VALUES (${tenant}, ${name}, ${kind}) RETURNING id`;
      ids[name] = c!.id as string;
    }
    await tx`INSERT INTO categorization_rules (tenant_id, category_id, payee_contains) VALUES (${tenant}, ${ids.Salary!}, 'acme payroll')`;
    const [b] = await tx`INSERT INTO budgets (tenant_id, mode, budget_year, name) VALUES (${tenant}, 'personal', 2026, 'Home 2026') RETURNING id`;
    budget = b!.id as string;
    for (let m = 1; m <= 12; m++) {
      const month = `2026-${String(m).padStart(2, "0")}-01`;
      for (const [cat, cents] of [["Salary", 500000n], ["Groceries", 80000n]] as const) {
        await tx`INSERT INTO budget_months (tenant_id, budget_id, month, category_id, planned_cents) VALUES (${tenant}, ${budget}, ${month}, ${ids[cat]!}, ${cents})`;
      }
    }
  });
  await asPerson(owner, (tx, c) => activateBudget(tx, c, budget));
  const preview = await previewFile("checking.csv", csv());
  if (preview.kind !== "table") throw new Error("preview");
  await asPerson(owner, (tx, c) => confirmImport(tx, c, { accountId: ids.account!, fileName: "checking.csv", preview, map: preview.proposedMap! }));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("clients", () => {
  it("accepts https and loopback redirects only", () => {
    expect(redirectUriOk("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectUriOk("http://localhost:6274/cb")).toBe(true);
    expect(redirectUriOk("http://evil.example.test/cb")).toBe(false);
    expect(redirectUriOk("https://a.example.test/cb#frag")).toBe(false);
    expect(redirectUriOk("javascript:alert(1)")).toBe(false);
  });

  it("registers a public client and reads a metadata document client", async () => {
    const c = await registerClient(db.app, { client_name: "Test Assistant", redirect_uris: [REDIRECT] });
    clientId = c.clientId;
    expect(await resolveClient(db.app, clientId, async () => ({}))).toMatchObject({ name: "Test Assistant", redirectUris: [REDIRECT] });
    await expect(registerClient(db.app, { redirect_uris: ["http://evil.example.test/cb"] })).rejects.toThrow();

    const url = "https://assistant.example.test/client.json";
    const doc = { client_id: url, client_name: "Doc Assistant", redirect_uris: [REDIRECT] };
    expect(await resolveClient(db.app, url, async () => doc)).toMatchObject({ kind: "metadata_document", name: "Doc Assistant" });
    // A document that names another client id is refused.
    expect(await resolveClient(db.app, "https://other.example.test/c.json", async () => doc)).toBeNull();
  });
});

describe("sign in for an assistant", () => {
  it("spends a code on a wrong PKCE verifier", async () => {
    const c = await createAuthorizationCode(db.app, owner, {
      clientId, tenantId: tenant, redirectUri: REDIRECT, codeChallenge: pkceChallenge(VERIFIER), scopes: parseScopes(null), resource: RESOURCE,
    });
    const wrong = "w".repeat(50);
    expect(await exchangeAuthorizationCode(db.app, { code: c, clientId, redirectUri: REDIRECT, codeVerifier: wrong, resource: RESOURCE })).toBeNull();
    expect(await exchangeAuthorizationCode(db.app, { code: c, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER, resource: RESOURCE })).toBeNull();
  });

  it("refuses a code for a tenant the login is not in, and a different redirect", async () => {
    const other = (await signUp(db.app, { email: "other@example.test", name: null, password: "third long password" }))!;
    expect(
      await code(createAuthorizationCode(db.app, other, {
        clientId, tenantId: tenant, redirectUri: REDIRECT, codeChallenge: pkceChallenge(VERIFIER), scopes: parseScopes(null), resource: RESOURCE,
      })),
    ).not.toBe("none");
    const c = await createAuthorizationCode(db.app, owner, {
      clientId, tenantId: tenant, redirectUri: REDIRECT, codeChallenge: pkceChallenge(VERIFIER), scopes: parseScopes(null), resource: RESOURCE,
    });
    expect(await exchangeAuthorizationCode(db.app, { code: c, clientId, redirectUri: `${REDIRECT}2`, codeVerifier: VERIFIER, resource: RESOURCE })).toBeNull();
  });

  it("issues tokens bound to the person and tenant", async () => {
    const t = await connect(owner);
    const auth = await verifyAssistantToken(db.app, t.accessToken);
    expect(auth).toMatchObject({ userId: owner, tenantId: tenant, clientName: "Test Assistant" });
    expect(auth!.scopes.sort()).toEqual(["budget:read", "checkup:run", "decisions:request", "transactions:write"]);
    expect(await verifyAssistantToken(db.app, t.refreshToken)).toBeNull();
  });
});

describe("tools", () => {
  let token: string;
  beforeAll(async () => {
    token = (await connect(owner)).accessToken;
  });

  it("lists budgets and the plan", async () => {
    const list = await call(token, "list_budgets");
    expect(list.structuredContent!.budgets).toEqual([expect.objectContaining({ id: budget, name: "Home 2026", mode: "personal", latestVersion: 1 })]);
    const plan = await call(token, "get_budget", { budget_id: budget, month: "2026-11" });
    expect(plan.structuredContent!.categories).toContainEqual(
      expect.objectContaining({ name: "Groceries", planned: { cents: 80000, display: "$800.00" } }),
    );
  });

  it("compares plan with actuals", async () => {
    const r = await call(token, "budget_vs_actual", { budget_id: budget, month: "2026-11" });
    expect(r.structuredContent!.categories).toContainEqual(
      expect.objectContaining({ name: "Groceries", actual: { cents: 93000, display: "$930.00" }, difference: { cents: -13000, display: "-$130.00" } }),
    );
    const bad = await call(token, "budget_vs_actual", { budget_id: budget, month: "2031-01" });
    expect(bad.isError).toBe(true);
  });

  it("runs a checkup whose amounts are the engine's", async () => {
    const r = await call(token, "run_checkup", { budget_id: budget });
    const groceries = r.structuredContent!.open.find((p: { title: string }) => /Groceries/.test(p.title));
    expect(groceries).toMatchObject({ from: { cents: 80000 }, to: { cents: 93000 } });
    expect(groceries.rule_text).toBe("Groceries averaged $930 a month over the last 3 months against a plan of $800.");
    const listed = await call(token, "list_suggestions", { budget_id: budget });
    expect(listed.structuredContent!.open.map((p: { id: string }) => p.id)).toContain(groceries.id);
  });

  it("keeps a viewer and a read-only connection to reading", async () => {
    const v = await connect(viewer);
    expect((await call(v.accessToken, "list_budgets")).isError).toBeUndefined();
    expect((await call(v.accessToken, "run_checkup", { budget_id: budget })).isError).toBe(true);
    const readOnly = await connect(owner, ["budget:read"]);
    const r = await call(readOnly.accessToken, "run_checkup", { budget_id: budget });
    expect(r.isError).toBe(true);
    expect(r.content[0]!.text).toMatch(/checkup:run/);
  });

  it("never lets an assistant decide, even when calling the core directly", async () => {
    const auth = (await verifyAssistantToken(db.app, token))!;
    const [p] = await asPerson(owner, (tx) => tx`SELECT id FROM proposals WHERE status = 'open' LIMIT 1`);
    expect(await code(asAssistant(db.app, auth, (tx, c) => acceptProposal(tx, c, p!.id as string)))).toBe("FORBIDDEN");
  });

  it("asks for a decision that only the person confirms in Living Budget", async () => {
    const listed = await call(token, "list_suggestions", { budget_id: budget });
    const groceries = listed.structuredContent!.open.find((p: { title: string }) => /Groceries/.test(p.title));
    const asked = await call(token, "request_decision", { suggestion_id: groceries.id, action: "accept" });
    const url: string = asked.structuredContent!.confirm_url;
    expect(url).toMatch(new RegExp(`^${APP}/app/${tenant}/decide/lbd_`));
    const linkToken = url.split("/decide/")[1]!;
    const decisionId = asked.structuredContent!.decision_id;

    expect((await call(token, "get_decision", { decision_id: decisionId })).structuredContent).toMatchObject({ state: "waiting", proposalStatus: "open" });
    // Asking changed nothing.
    const [still] = await asPerson(owner, (tx) => tx`SELECT status FROM proposals WHERE id = ${groceries.id}`);
    expect(still!.status).toBe("open");

    // Only the person who connected the assistant can open it.
    expect(await code(asPerson(viewer, (tx, c) => openDecisionLink(tx, c, linkToken)))).toBe("NOT_FOUND");
    const page = await asPerson(owner, (tx, c) => openDecisionLink(tx, c, linkToken));
    expect(page).toMatchObject({ action: "accept", usable: true, clientName: "Test Assistant", proposal: { fromCents: 80000n, toCents: 93000n } });

    const done = await asPerson(owner, (tx, c) => confirmDecisionLink(tx, c, linkToken, { choice: "accept" }));
    expect(done.outcome).toBe("accepted");
    expect(await code(asPerson(owner, (tx, c) => confirmDecisionLink(tx, c, linkToken, { choice: "accept" })))).toBe("CONFLICT");

    const status = await call(token, "get_decision", { decision_id: decisionId });
    expect(status.structuredContent).toMatchObject({ state: "accepted", proposalStatus: "accepted", budgetVersion: 2 });
    const versions = await call(token, "list_versions", { budget_id: budget });
    expect(versions.structuredContent!.versions[0]).toMatchObject({ version: 2, reason: "accepted_proposal" });
  });

  it("lists bills, goals, alerts, and transactions, and adds manual transactions with scope enforcement", async () => {
    const bills = await call(token, "list_bills");
    expect(bills.isError).toBeUndefined();
    expect(Array.isArray(bills.structuredContent!.bills)).toBe(true);

    const goals = await call(token, "list_goals");
    expect(goals.isError).toBeUndefined();
    expect(Array.isArray(goals.structuredContent!.goals)).toBe(true);

    const alerts = await call(token, "get_alerts", { budget_id: budget, month: "2026-11" });
    expect(alerts.isError).toBeUndefined();
    expect(Array.isArray(alerts.structuredContent!.categories)).toBe(true);

    const txns = await call(token, "list_transactions", { month: "2026-11", limit: 10 });
    expect(txns.isError).toBeUndefined();
    expect(txns.structuredContent!.accounts.length).toBeGreaterThan(0);

    // Scope enforcement: read-only token cannot add_transaction
    const readOnly = await connect(owner, ["budget:read"]);
    const denied = await call(readOnly.accessToken, "add_transaction", { payee: "Coffee Shop", amount_cents: -550, date: "2026-12-15" });
    expect(denied.isError).toBe(true);
    expect(denied.content[0]!.text).toMatch(/transactions:write/);

    // Viewer cannot add_transaction even with transactions:write scope
    const v = await connect(viewer, ["budget:read", "transactions:write"]);
    const viewerDenied = await call(v.accessToken, "add_transaction", { payee: "Coffee Shop", amount_cents: -550, date: "2026-12-15" });
    expect(viewerDenied.isError).toBe(true);

    // Owner with transactions:write succeeds
    const accountId = txns.structuredContent!.accounts[0].id as string;
    const added = await call(token, "add_transaction", {
      account_id: accountId,
      payee: "Corner Coffee",
      amount_cents: -675,
      date: "2026-12-15",
      note: "Added via MCP",
    });
    expect(added.isError).toBeUndefined();
    expect(added.structuredContent!.amount).toEqual({ cents: -675, display: "-$6.75" });

    const decTxns = await call(token, "list_transactions", { month: "2026-12", search: "corner coffee" });
    expect(decTxns.structuredContent!.transactions).toContainEqual(
      expect.objectContaining({ payee: "Corner Coffee", amount: { cents: -675, display: "-$6.75" } }),
    );
  });
});

describe("tokens over time", () => {
  it("rotates refresh tokens and ends the connection when an old one is reused", async () => {
    const first = await connect(owner);
    const second = await refreshAssistantTokens(db.app, { refreshToken: first.refreshToken, clientId });
    expect(second).not.toBeNull();
    expect(await verifyAssistantToken(db.app, second!.accessToken)).not.toBeNull();
    expect(await refreshAssistantTokens(db.app, { refreshToken: first.refreshToken, clientId })).toBeNull();
    expect(await verifyAssistantToken(db.app, second!.accessToken)).toBeNull();
    expect(await refreshAssistantTokens(db.app, { refreshToken: second!.refreshToken, clientId })).toBeNull();
  });

  it("stops working when revoked or when the person leaves the household", async () => {
    const t = await connect(owner);
    const auth = (await verifyAssistantToken(db.app, t.accessToken))!;
    expect(await code(asPerson(viewer, (tx, c) => revokeAssistantConnection(tx, c, auth.connectionId)))).toBe("FORBIDDEN");
    await asPerson(owner, (tx, c) => revokeAssistantConnection(tx, c, auth.connectionId));
    expect(await verifyAssistantToken(db.app, t.accessToken)).toBeNull();

    const v = await connect(viewer);
    await asPerson(owner, (tx) => tx`UPDATE user_tenant_memberships SET active = false WHERE user_id = ${viewer}`);
    expect(await verifyAssistantToken(db.app, v.accessToken)).toBeNull();
    expect((await call(v.accessToken, "list_budgets")).unauthorized).toBe(true);
  });
});

describe("protocol", () => {
  it("lists the tools with read and write hints to a 2026-07-28 client", async () => {
    const t = await connect(owner);
    const auth = (await verifyAssistantToken(db.app, t.accessToken))!;
    const req = new Request(RESOURCE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2026-07-28",
        "mcp-method": "tools/list",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
          },
        },
      }),
    });
    const res = await handler().fetch(req, { authInfo: authInfoFor(t.accessToken, auth, RESOURCE) });
    const body = await res.text();
    expect(res.status, body).toBe(200);
    const json = JSON.parse(body.startsWith("event:") || body.startsWith("data:") ? body.split("data: ")[1]!.split("\n")[0]! : body);
    const tools = json.result.tools as { name: string; annotations: { readOnlyHint: boolean } }[];
    expect(tools.map((x) => x.name).sort()).toEqual([
      "add_transaction",
      "budget_vs_actual",
      "get_alerts",
      "get_budget",
      "get_decision",
      "list_bills",
      "list_budgets",
      "list_goals",
      "list_suggestions",
      "list_transactions",
      "list_versions",
      "request_decision",
      "run_checkup",
    ]);
    expect(tools.filter((x) => x.annotations.readOnlyHint).length).toBe(10);
  });
});
