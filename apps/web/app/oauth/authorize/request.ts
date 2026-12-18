import "server-only";
import { parseScopes, resolveClient, type AssistantClient, type AssistantScope } from "@livingbudget/core";
import { fetchClientMetadata, isOurResource, issuer, resourceUrl } from "@/lib/assistant";
import { sql } from "@/lib/server";

// One authorization request, checked the same way when the consent page shows and again when
// the person answers it (the form's hidden fields are never trusted on their own).

export type AuthorizeParams = Record<string, string | undefined>;

export type Checked =
  /** Nothing can be sent back to the assistant: show the problem on the page. */
  | { kind: "page_error"; message: string }
  /** Send the assistant back an OAuth error. */
  | { kind: "redirect_error"; to: string }
  | {
      kind: "ok";
      client: AssistantClient;
      redirectUri: string;
      state: string | null;
      codeChallenge: string;
      scopes: AssistantScope[];
      resource: string;
    };

export function backTo(redirectUri: string, values: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(values)) if (v !== null) u.searchParams.set(k, v);
  u.searchParams.set("iss", issuer());
  return u.toString();
}

export async function checkAuthorize(p: AuthorizeParams): Promise<Checked> {
  const clientId = p.client_id;
  if (!clientId) return { kind: "page_error", message: "The assistant did not say who it is (no client_id)." };
  const client = await resolveClient(sql(), clientId, fetchClientMetadata);
  if (!client) return { kind: "page_error", message: "This assistant could not be identified. Try connecting again from the assistant." };
  const redirectUri = p.redirect_uri ?? (client.redirectUris.length === 1 ? client.redirectUris[0]! : undefined);
  if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
    return { kind: "page_error", message: "The assistant's return address does not match what it registered." };
  }
  const state = p.state ?? null;
  const fail = (error: string, description: string): Checked => ({
    kind: "redirect_error",
    to: backTo(redirectUri, { error, error_description: description, state }),
  });
  if (p.response_type !== "code") return fail("unsupported_response_type", "Only response_type=code is supported.");
  if (p.code_challenge_method !== "S256" || !p.code_challenge || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge)) {
    return fail("invalid_request", "A PKCE S256 code_challenge is required.");
  }
  if (p.resource && !isOurResource(p.resource)) return fail("invalid_target", "This server only issues tokens for its own MCP endpoint.");
  return { kind: "ok", client, redirectUri, state, codeChallenge: p.code_challenge, scopes: parseScopes(p.scope), resource: resourceUrl() };
}

export const AUTHORIZE_FIELDS = ["client_id", "redirect_uri", "response_type", "state", "code_challenge", "code_challenge_method", "scope", "resource"] as const;
