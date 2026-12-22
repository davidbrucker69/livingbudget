import { createHash, randomBytes } from "node:crypto";
import { asUser, withTenant, type Sql, type Tx } from "@livingbudget/db";
import { callerIn, requireEdit, requireFeature, type Caller } from "./access.js";
import { audit, track } from "./audit.js";
import { acceptBusinessProposal } from "./business.js";
import { acceptProposal, declineProposal } from "./decide.js";
import { LbError, badInput, forbidden, notFound } from "./errors.js";
import { checkAmount, loadBudget } from "./plans.js";
import { tokenHash } from "./auth.js";

// The assistant connector (Model Context Protocol). Living Budget is the OAuth 2.1
// authorization server for it: authorization code with PKCE (S256), public clients only,
// identified by a Client ID Metadata Document (an https client_id) or by registration.
// A connection is bound to one person, one tenant and the scopes shown at consent.
//
// The numbers rule holds because an assistant only reads what the engine stored and runs the
// same checkup as the app. It never decides: it can ask for a decision, which makes a
// single-use link the person opens signed in to Living Budget and confirms there.

export const ASSISTANT_SCOPES = ["budget:read", "checkup:run", "decisions:request", "transactions:write"] as const;
export type AssistantScope = (typeof ASSISTANT_SCOPES)[number];

export const SCOPE_LABELS: Record<AssistantScope, string> = {
  "budget:read": "See your budgets, plan-vs-actual, checkup suggestions, bills, goals, alerts, transactions and budget versions",
  "checkup:run": "Run a checkup of your budget",
  "decisions:request": "Ask you to accept or decline a suggestion (you confirm in Living Budget)",
  "transactions:write": "Add a manual transaction to an account",
};

const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;
const CODE_SECONDS = 60;
const DECISION_MINUTES = 15;
const METADATA_REFRESH_MS = 24 * 3600_000;

const b64url = (b: Buffer) => b.toString("base64url");
const newSecret = (prefix: string) => `${prefix}_${b64url(randomBytes(32))}`;

/** The PKCE S256 challenge of a verifier. */
export const pkceChallenge = (verifier: string) => b64url(createHash("sha256").update(verifier).digest());
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/** Requested scopes, keeping only known ones. Nothing asked (or nothing known) means all. */
export function parseScopes(raw: string | null | undefined): AssistantScope[] {
  const asked = (raw ?? "").split(/\s+/).filter(Boolean);
  const known = ASSISTANT_SCOPES.filter((s) => asked.includes(s));
  return known.length ? known : [...ASSISTANT_SCOPES];
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A redirect an assistant may use: https anywhere, http only to this machine; no fragment. */
export function redirectUriOk(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && LOOPBACK.has(u.hostname);
}

export interface AssistantClient {
  clientId: string;
  kind: "metadata_document" | "registered";
  name: string;
  uri: string | null;
  redirectUris: string[];
}

const cleanName = (raw: unknown, fallback: string) => {
  const n = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "";
  return n || fallback;
};

const cleanUri = (raw: unknown) => (typeof raw === "string" && /^https:\/\//.test(raw) && raw.length <= 500 ? raw : null);

/** Dynamic client registration (RFC 7591), kept for clients without a metadata document. */
export async function registerClient(sql: Sql, body: Record<string, unknown>): Promise<AssistantClient> {
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 10 || !uris.every(redirectUriOk)) {
    throw badInput("redirect_uris must be 1 to 10 https addresses (or http to localhost).");
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") throw badInput("Only public clients (token_endpoint_auth_method none) are supported.");
  const client: AssistantClient = {
    clientId: newSecret("lbc"),
    kind: "registered",
    name: cleanName(body.client_name, "AI assistant"),
    uri: cleanUri(body.client_uri),
    redirectUris: uris as string[],
  };
  await sql`SELECT lb_oauth_client_save(${client.clientId}, 'registered', ${client.name}, ${client.uri}, ${client.redirectUris})`;
  return client;
}

/** Reads a Client ID Metadata Document. The web app passes one that refuses private addresses. */
export type MetadataFetch = (url: string) => Promise<unknown>;

/** A client by its id: a registered one, or a metadata document fetched (and kept a day). */
export async function resolveClient(sql: Sql, clientId: string, fetchMetadata: MetadataFetch): Promise<AssistantClient | null> {
  if (clientId.length < 8 || clientId.length > 2000) return null;
  const [row] = await sql`SELECT * FROM lb_oauth_client_get(${clientId})`;
  const stored: AssistantClient | null = row
    ? {
        clientId: row.client_id as string,
        kind: row.kind as AssistantClient["kind"],
        name: row.client_name as string,
        uri: (row.client_uri as string | null) ?? null,
        redirectUris: row.redirect_uris as string[],
      }
    : null;
  if (!clientId.startsWith("https://")) return stored;
  if (stored && Date.now() - (row!.refreshed_at as Date).getTime() < METADATA_REFRESH_MS) return stored;

  let doc: unknown;
  try {
    doc = await fetchMetadata(clientId);
  } catch {
    return stored;
  }
  if (!doc || typeof doc !== "object") return null;
  const d = doc as Record<string, unknown>;
  const uris = d.redirect_uris;
  if (d.client_id !== clientId || !Array.isArray(uris) || uris.length < 1 || uris.length > 10 || !uris.every(redirectUriOk)) return null;
  const client: AssistantClient = {
    clientId,
    kind: "metadata_document",
    name: cleanName(d.client_name, new URL(clientId).hostname),
    uri: cleanUri(d.client_uri),
    redirectUris: uris as string[],
  };
  await sql`SELECT lb_oauth_client_save(${client.clientId}, 'metadata_document', ${client.name}, ${client.uri}, ${client.redirectUris})`;
  return client;
}

/** After consent: a one-minute, single-use code for the signed in login and one of its tenants. */
export async function createAuthorizationCode(
  sql: Sql,
  userId: string,
  input: { clientId: string; tenantId: string; redirectUri: string; codeChallenge: string; scopes: readonly AssistantScope[]; resource: string },
): Promise<string> {
  if (!CHALLENGE.test(input.codeChallenge)) throw badInput("A PKCE S256 code challenge is required.");
  const scopes = ASSISTANT_SCOPES.filter((s) => input.scopes.includes(s));
  if (!scopes.length) throw badInput("Pick at least one permission.");
  await withTenant(sql, { tenantId: input.tenantId, userId }, async (tx) => {
    const c = await callerIn(tx, userId, input.tenantId);
    requireFeature(c, "assistant_connector");
  });
  const code = newSecret("lbo");
  const expires = new Date(Date.now() + CODE_SECONDS * 1000);
  await asUser(sql, userId, (tx) =>
    tx`SELECT lb_oauth_code_create(${tokenHash(code)}, ${input.clientId}, ${input.tenantId}, ${input.redirectUri},
      ${input.codeChallenge}, ${scopes}, ${input.resource}, ${expires})`,
  );
  return code;
}

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scopes: AssistantScope[];
}

function newTokens() {
  const now = Date.now();
  return {
    access: newSecret("lba"),
    refresh: newSecret("lbr"),
    accessExpires: new Date(now + ACCESS_SECONDS * 1000),
    refreshExpires: new Date(now + REFRESH_DAYS * 86_400_000),
  };
}

/** The token endpoint's authorization_code grant. Null for anything that does not check out. */
export async function exchangeAuthorizationCode(
  sql: Sql,
  input: { code: string; clientId: string; redirectUri: string; codeVerifier: string; resource: string | null },
): Promise<TokenSet | null> {
  if (!VERIFIER.test(input.codeVerifier) || input.code.length > 200) return null;
  const t = newTokens();
  const [row] = await sql`SELECT * FROM lb_oauth_code_exchange(${tokenHash(input.code)}, ${input.clientId}, ${input.redirectUri},
    ${input.resource}, ${pkceChallenge(input.codeVerifier)}, ${tokenHash(t.access)}, ${t.accessExpires}, ${tokenHash(t.refresh)}, ${t.refreshExpires})`;
  if (!row) return null;
  return { accessToken: t.access, refreshToken: t.refresh, expiresIn: ACCESS_SECONDS, scopes: row.scopes as AssistantScope[] };
}

/** The token endpoint's refresh_token grant: the old refresh token is spent, a new pair issued. */
export async function refreshAssistantTokens(sql: Sql, input: { refreshToken: string; clientId: string }): Promise<TokenSet | null> {
  if (input.refreshToken.length > 200) return null;
  const t = newTokens();
  const [row] = await sql`SELECT * FROM lb_assistant_refresh(${tokenHash(input.refreshToken)}, ${input.clientId},
    ${tokenHash(t.access)}, ${t.accessExpires}, ${tokenHash(t.refresh)}, ${t.refreshExpires})`;
  if (!row) return null;
  return { accessToken: t.access, refreshToken: t.refresh, expiresIn: ACCESS_SECONDS, scopes: row.scopes as AssistantScope[] };
}

export interface AssistantAuth {
  connectionId: string;
  userId: string;
  tenantId: string;
  clientId: string;
  clientName: string;
  scopes: AssistantScope[];
  expiresAt: Date;
}

/** The connection behind a live access token, or null. */
export async function verifyAssistantToken(sql: Sql, token: string): Promise<AssistantAuth | null> {
  if (!/^lba_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [row] = await sql`SELECT * FROM lb_assistant_token_find(${tokenHash(token)})`;
  if (!row) return null;
  return {
    connectionId: row.connection_id as string,
    userId: row.user_id as string,
    tenantId: row.tenant_id as string,
    clientId: row.client_id as string,
    clientName: row.client_name as string,
    scopes: row.scopes as AssistantScope[],
    expiresAt: row.expires_at as Date,
  };
}

/** Run assistant work as the connected person inside the connected tenant. */
export async function asAssistant<T>(sql: Sql, auth: AssistantAuth, work: (tx: Tx, c: Caller) => Promise<T>): Promise<T> {
  return withTenant(sql, { tenantId: auth.tenantId, userId: auth.userId }, async (tx) => {
    const base = await callerIn(tx, auth.userId, auth.tenantId);
    requireFeature(base, "assistant_connector");
    const c: Caller = { ...base, assistant: { connectionId: auth.connectionId, clientName: auth.clientName, scopes: auth.scopes } };
    return work(tx, c);
  });
}

export function requireScope(c: Caller, scope: AssistantScope): void {
  if (c.assistant && !c.assistant.scopes.includes(scope)) throw forbidden(`This connection was not given the ${scope} permission.`);
}

// ---------------------------------------------------------------------------------------------
// Connections, for the Connected assistants page.

export async function listAssistantConnections(tx: Tx, c: Caller) {
  const rows = await tx`SELECT a.id, a.client_name, a.client_id, a.scopes, a.created_at, a.last_used_at, a.user_id
    FROM assistant_connections a WHERE a.revoked_at IS NULL ORDER BY a.created_at DESC`;
  const owner = c.role === "owner" || c.role === "co_owner";
  return rows
    .filter((r) => owner || r.user_id === c.userId)
    .map((r) => ({
      id: r.id as string,
      clientName: r.client_name as string,
      clientId: r.client_id as string,
      scopes: r.scopes as string[],
      createdAt: r.created_at as Date,
      lastUsedAt: (r.last_used_at as Date | null) ?? null,
      mine: r.user_id === c.userId,
    }));
}

/** End a connection and every token it holds. Your own, or any as an owner or co-owner. */
export async function revokeAssistantConnection(tx: Tx, c: Caller, connectionId: string) {
  if (!c.userId || c.assistant) throw forbidden();
  const [a] = await tx`SELECT id, user_id, client_name FROM assistant_connections WHERE id = ${connectionId} AND revoked_at IS NULL FOR UPDATE`;
  if (!a) throw notFound("That connection");
  if (a.user_id !== c.userId && c.role !== "owner" && c.role !== "co_owner") throw forbidden();
  await tx`UPDATE assistant_connections SET revoked_at = now(), revoked_by = ${c.userId} WHERE id = ${connectionId}`;
  await audit(tx, c, "assistant.revoked", { type: "assistant_connection", id: connectionId }, null, { client: a.client_name });
}

// ---------------------------------------------------------------------------------------------
// Reads an assistant gets. Amounts are integer cents as stored by the engine or a person.

export async function budgetsList(tx: Tx) {
  const rows = await tx`SELECT b.id, b.name, b.mode, b.budget_year, b.status,
      (SELECT max(v.version_no) FROM budget_versions v WHERE v.budget_id = b.id) AS version_no
    FROM budgets b WHERE b.status <> 'archived' ORDER BY b.budget_year DESC, b.name, b.id`;
  return rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    mode: r.mode as "personal" | "business",
    year: Number(r.budget_year),
    status: r.status as string,
    latestVersion: r.version_no === null ? null : Number(r.version_no),
  }));
}

export async function proposalsList(tx: Tx, budgetId: string) {
  await loadBudget(tx, budgetId);
  const open = await tx`SELECT id, key, kind, title, rule_text, model_explanation, hold, from_cents, to_cents, status, created_at
    FROM proposals WHERE budget_id = ${budgetId} AND status IN ('open', 'suppressed') ORDER BY status, key`;
  const decided = await tx`SELECT id, key, kind, title, from_cents, to_cents, edited_to_cents, status, decided_at, version_no
    FROM proposals WHERE budget_id = ${budgetId} AND status IN ('accepted', 'edited_accepted', 'declined')
    ORDER BY decided_at DESC, id LIMIT 20`;
  const [review] = await tx`SELECT id, kind, run_at, books_through, summary, version_no, proposal_count, suppressed_count
    FROM reviews WHERE budget_id = ${budgetId} ORDER BY run_at DESC, id DESC LIMIT 1`;
  return { open, decided, review: review ?? null };
}

export async function versionsList(tx: Tx, budgetId: string) {
  await loadBudget(tx, budgetId);
  return tx`SELECT v.version_no, v.reason, to_char(v.effective_on, 'YYYY-MM-DD') AS effective_on, v.created_at, v.proposal_id,
      p.title AS proposal_title
    FROM budget_versions v LEFT JOIN proposals p ON p.id = v.proposal_id
    WHERE v.budget_id = ${budgetId} ORDER BY v.version_no DESC LIMIT 50`;
}

// ---------------------------------------------------------------------------------------------
// Decisions: asked for by an assistant, confirmed by the person in Living Budget.

/** Ask the person to accept or decline a suggestion. Changes nothing; returns a single-use link token. */
export async function requestDecision(tx: Tx, c: Caller, input: { proposalId: string; action: "accept" | "decline" }) {
  if (!c.assistant || !c.userId) throw forbidden();
  requireScope(c, "decisions:request");
  requireEdit(c);
  const [p] = await tx`SELECT id, status, title, from_cents, to_cents FROM proposals WHERE id = ${input.proposalId}`;
  if (!p) throw notFound("That suggestion");
  if (p.status !== "open") throw new LbError("CONFLICT", "That suggestion was already decided or replaced. Run a new checkup.");
  if (input.action === "accept" && (p.from_cents === null || p.to_cents === null)) throw badInput("This finding has no amount to accept.");
  const token = newSecret("lbd");
  const [link] = await tx`INSERT INTO decision_links (tenant_id, proposal_id, connection_id, user_id, action, token_hash, expires_at)
    VALUES (${c.tenantId}, ${p.id}, ${c.assistant.connectionId}, ${c.userId}, ${input.action}, ${tokenHash(token)},
      ${new Date(Date.now() + DECISION_MINUTES * 60_000)})
    RETURNING id, expires_at`;
  await audit(tx, c, "assistant.decision_requested", { type: "proposal", id: p.id as string }, null, {
    action: input.action,
    client: c.assistant.clientName,
  });
  await track(tx, c, "assistant.decision_requested", { outcome: input.action });
  return { linkId: link!.id as string, token, expiresAt: link!.expires_at as Date };
}

/** Where a decision an assistant asked for stands. */
export async function decisionStatus(tx: Tx, linkId: string) {
  const [d] = await tx`SELECT d.id, d.action, d.expires_at, d.used_at, d.outcome, p.status AS proposal_status, p.version_no
    FROM decision_links d JOIN proposals p ON p.id = d.proposal_id WHERE d.id = ${linkId}`;
  if (!d) throw notFound("That decision request");
  const state = d.outcome ?? ((d.expires_at as Date) <= new Date() ? "expired" : "waiting");
  return {
    id: d.id as string,
    requested: d.action as string,
    state: state as "waiting" | "expired" | "accepted" | "edited_accepted" | "declined" | "cancelled",
    proposalStatus: d.proposal_status as string,
    budgetVersion: d.version_no === null ? null : Number(d.version_no),
  };
}

async function linkFor(tx: Tx, c: Caller, token: string, lock: boolean) {
  if (!c.userId || c.assistant) throw forbidden("Open this link signed in to Living Budget.");
  if (!/^lbd_[A-Za-z0-9_-]{43}$/.test(token)) throw notFound("That decision link");
  const rows = lock
    ? await tx`SELECT * FROM decision_links WHERE token_hash = ${tokenHash(token)} FOR UPDATE`
    : await tx`SELECT * FROM decision_links WHERE token_hash = ${tokenHash(token)}`;
  const d = rows[0];
  // Made for the person who connected the assistant; anyone else sees nothing.
  if (!d || d.user_id !== c.userId) throw notFound("That decision link");
  return d;
}

/** The decision page: what was asked and the engine's amounts, without changing anything. */
export async function openDecisionLink(tx: Tx, c: Caller, token: string) {
  const d = await linkFor(tx, c, token, false);
  const [p] = await tx`SELECT p.id, p.budget_id, p.title, p.rule_text, p.model_explanation, p.from_cents, p.to_cents, p.status,
      b.name AS budget_name, b.mode
    FROM proposals p JOIN budgets b ON b.id = p.budget_id WHERE p.id = ${d.proposal_id as string}`;
  const [conn] = await tx`SELECT client_name FROM assistant_connections WHERE id = ${d.connection_id as string}`;
  const usable = !d.used_at && (d.expires_at as Date) > new Date() && p!.status === "open";
  return {
    action: d.action as "accept" | "decline",
    clientName: (conn?.client_name as string | undefined) ?? "Your assistant",
    usable,
    outcome: (d.outcome as string | null) ?? null,
    expired: !d.used_at && (d.expires_at as Date) <= new Date(),
    proposal: {
      id: p!.id as string,
      budgetId: p!.budget_id as string,
      budgetName: p!.budget_name as string,
      mode: p!.mode as "personal" | "business",
      title: p!.title as string,
      ruleText: p!.rule_text as string,
      explanation: (p!.model_explanation as string | null) ?? null,
      fromCents: (p!.from_cents as bigint | null) ?? null,
      toCents: (p!.to_cents as bigint | null) ?? null,
      status: p!.status as string,
    },
  };
}

/**
 * The person's own decision on the decision page. Runs the same accept or decline as the
 * app (the engine is re-run for that key before anything is written); an edited amount is
 * recorded as the person's. The link is spent only when the decision goes through.
 */
export async function confirmDecisionLink(
  tx: Tx,
  c: Caller,
  token: string,
  input: { choice: "accept" | "edit" | "decline" | "cancel"; editedToCents?: bigint },
) {
  const d = await linkFor(tx, c, token, true);
  if (d.used_at) throw new LbError("CONFLICT", "This link was already used.");
  if ((d.expires_at as Date) <= new Date()) throw new LbError("STALE", "This link has ended. Ask your assistant again, or decide in your budget.");
  const proposalId = d.proposal_id as string;
  let outcome: "accepted" | "edited_accepted" | "declined" | "cancelled";
  if (input.choice === "cancel") {
    outcome = "cancelled";
  } else if (input.choice === "decline") {
    await declineProposal(tx, c, proposalId);
    outcome = "declined";
  } else {
    const [p] = await tx`SELECT budget_id FROM proposals WHERE id = ${proposalId}`;
    const budget = await loadBudget(tx, p!.budget_id as string);
    const opts = input.choice === "edit" ? { editedToCents: input.editedToCents } : {};
    if (input.choice === "edit") {
      if (input.editedToCents === undefined) throw badInput("Enter your amount.");
      checkAmount(input.editedToCents);
    }
    const r = budget.mode === "business" ? await acceptBusinessProposal(tx, c, proposalId, opts) : await acceptProposal(tx, c, proposalId, opts);
    outcome = r.status === "edited_accepted" ? "edited_accepted" : "accepted";
  }
  await tx`UPDATE decision_links SET used_at = now(), outcome = ${outcome} WHERE id = ${d.id as string}`;
  await audit(tx, c, "assistant.decision_confirmed", { type: "proposal", id: proposalId }, null, { requested: d.action, outcome });
  return { outcome, budgetId: (await tx`SELECT budget_id FROM proposals WHERE id = ${proposalId}`)[0]!.budget_id as string };
}
