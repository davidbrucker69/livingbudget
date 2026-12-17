-- 0008 ASSISTANTS: the connector that lets a person use Living Budget from an AI assistant
-- (Claude or any client of the Model Context Protocol).
--
-- Living Budget is its own OAuth 2.1 authorization server for this. A person signs in, picks
-- ONE household or business, and the assistant gets tokens bound to that person, that tenant
-- and the scopes shown. Only the SHA-256 of a code or token is stored.
--
-- - oauth_clients, oauth_codes and assistant_tokens hold no tenant data and have no grant:
--   only the definer functions below touch them.
-- - assistant_connections and decision_links are tenant tables (row level security).
-- - An assistant never decides a proposal. It can ask for a decision, which makes a single-use
--   decision link; the person opens it signed in to Living Budget and confirms there.

-- Clients: a Client ID Metadata Document (client_id is its https URL) or a registered client.
CREATE TABLE oauth_clients (
  client_id text PRIMARY KEY,
  kind text NOT NULL,
  client_name text NOT NULL,
  client_uri text NULL,
  redirect_uris text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT oauth_clients_kind CHECK (kind IN ('metadata_document', 'registered')),
  CONSTRAINT oauth_clients_id_length CHECK (char_length(client_id) BETWEEN 8 AND 2000),
  CONSTRAINT oauth_clients_name_length CHECK (char_length(client_name) BETWEEN 1 AND 120),
  CONSTRAINT oauth_clients_redirects CHECK (cardinality(redirect_uris) BETWEEN 1 AND 10)
);
ALTER TABLE oauth_clients ENABLE ROW LEVEL SECURITY;

-- Authorization codes: one minute, once, PKCE S256 only.
CREATE TABLE oauth_codes (
  code_hash text PRIMARY KEY,
  client_id text NOT NULL REFERENCES oauth_clients (client_id),
  user_id uuid NOT NULL REFERENCES users (id),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  scopes text[] NOT NULL,
  resource text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT oauth_codes_hash_shape CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT oauth_codes_challenge_shape CHECK (code_challenge ~ '^[A-Za-z0-9_-]{43}$')
);
ALTER TABLE oauth_codes ENABLE ROW LEVEL SECURITY;

-- A connection: one person, one tenant, one assistant, some scopes. Revoking it ends every
-- token it holds.
CREATE TABLE assistant_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NOT NULL REFERENCES users (id),
  client_id text NOT NULL,
  client_name text NOT NULL,
  scopes text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NULL,
  revoked_at timestamptz NULL,
  revoked_by uuid NULL REFERENCES users (id),
  CONSTRAINT assistant_connections_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT assistant_connections_scopes CHECK (
    cardinality(scopes) >= 1 AND scopes <@ ARRAY['budget:read', 'checkup:run', 'decisions:request']::text[]),
  CONSTRAINT assistant_connections_revoked CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE INDEX assistant_connections_user ON assistant_connections (tenant_id, user_id);
SELECT lb_tenant_table('assistant_connections');

-- Tokens: access tokens last an hour; refresh tokens rotate and a reused one ends the connection.
CREATE TABLE assistant_tokens (
  token_hash text PRIMARY KEY,
  -- The tenant is kept here too, so the definers can bind the tenant before they read the
  -- connection (its row level security is forced, even for the owner).
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  connection_id uuid NOT NULL REFERENCES assistant_connections (id),
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT assistant_tokens_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT assistant_tokens_kind CHECK (kind IN ('access', 'refresh'))
);
CREATE INDEX assistant_tokens_connection ON assistant_tokens (connection_id);
ALTER TABLE assistant_tokens ENABLE ROW LEVEL SECURITY;

-- A decision an assistant asked for. Nothing changes until the same person opens the link
-- signed in to Living Budget and confirms; the confirm runs the normal accept or decline.
CREATE TABLE decision_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  proposal_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id),
  action text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  outcome text NULL,
  CONSTRAINT decision_links_proposal FOREIGN KEY (tenant_id, proposal_id) REFERENCES proposals (tenant_id, id),
  CONSTRAINT decision_links_connection FOREIGN KEY (tenant_id, connection_id) REFERENCES assistant_connections (tenant_id, id),
  CONSTRAINT decision_links_action CHECK (action IN ('accept', 'decline')),
  CONSTRAINT decision_links_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT decision_links_outcome CHECK (
    (used_at IS NULL) = (outcome IS NULL)
    AND (outcome IS NULL OR outcome IN ('accepted', 'edited_accepted', 'declined', 'cancelled')))
);
CREATE INDEX decision_links_proposal ON decision_links (tenant_id, proposal_id);
SELECT lb_tenant_table('decision_links');

-- Save a client: a registration, or a fetched metadata document (refreshed in place).
CREATE FUNCTION lb_oauth_client_save(p_client_id text, p_kind text, p_name text, p_uri text, p_redirects text[])
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO oauth_clients (client_id, kind, client_name, client_uri, redirect_uris)
  VALUES (p_client_id, p_kind, p_name, p_uri, p_redirects)
  ON CONFLICT (client_id) DO UPDATE SET client_name = EXCLUDED.client_name, client_uri = EXCLUDED.client_uri,
    redirect_uris = EXCLUDED.redirect_uris, refreshed_at = now()
  WHERE oauth_clients.kind = EXCLUDED.kind
$$;

CREATE FUNCTION lb_oauth_client_get(p_client_id text)
  RETURNS TABLE (client_id text, kind text, client_name text, client_uri text, redirect_uris text[], refreshed_at timestamptz)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT c.client_id, c.kind, c.client_name, c.client_uri, c.redirect_uris, c.refreshed_at FROM oauth_clients c
  WHERE c.client_id = p_client_id
$$;

-- A code for the signed in login, for a tenant it is an active member of. Called from the
-- consent screen, inside the login's own transaction (app.user_id set).
CREATE FUNCTION lb_oauth_code_create(p_hash text, p_client text, p_tenant uuid, p_redirect text,
    p_challenge text, p_scopes text[], p_resource text, p_expires timestamptz)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lb_user() IS NULL OR NOT EXISTS (SELECT 1 FROM user_tenant_memberships m
      WHERE m.user_id = lb_user() AND m.tenant_id = p_tenant AND m.active) THEN
    RAISE EXCEPTION 'not a member of that tenant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM oauth_clients c WHERE c.client_id = p_client AND p_redirect = ANY (c.redirect_uris)) THEN
    RAISE EXCEPTION 'unknown client or redirect' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO oauth_codes (code_hash, client_id, user_id, tenant_id, redirect_uri, code_challenge, scopes, resource, expires_at)
  VALUES (p_hash, p_client, lb_user(), p_tenant, p_redirect, p_challenge, p_scopes, p_resource, p_expires);
END
$$;

-- Trade a code for a connection and its first tokens. Everything is checked here, in one
-- place: the code is live and unused, the client, redirect, resource and PKCE challenge match,
-- and the login is still an active member. A used code is spent even when a check fails.
CREATE FUNCTION lb_oauth_code_exchange(p_code_hash text, p_client text, p_redirect text, p_resource text,
    p_challenge text, p_access_hash text, p_access_expires timestamptz, p_refresh_hash text, p_refresh_expires timestamptz)
  RETURNS TABLE (connection_id uuid, tenant_id uuid, scopes text[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v oauth_codes%ROWTYPE;
  v_name text;
  v_conn uuid;
BEGIN
  UPDATE oauth_codes c SET used_at = now()
    WHERE c.code_hash = p_code_hash AND c.used_at IS NULL AND c.expires_at > now()
    RETURNING c.* INTO v;
  IF v.code_hash IS NULL OR v.client_id <> p_client OR v.redirect_uri <> p_redirect OR v.code_challenge <> p_challenge
      OR (p_resource IS NOT NULL AND v.resource <> p_resource) THEN
    RETURN;
  END IF;
  PERFORM set_config('app.tenant_id', v.tenant_id::text, true);
  IF NOT EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = v.user_id AND m.tenant_id = v.tenant_id AND m.active) THEN
    RETURN;
  END IF;
  SELECT c.client_name INTO v_name FROM oauth_clients c WHERE c.client_id = v.client_id;
  INSERT INTO assistant_connections (tenant_id, user_id, client_id, client_name, scopes)
    VALUES (v.tenant_id, v.user_id, v.client_id, v_name, v.scopes) RETURNING id INTO v_conn;
  INSERT INTO assistant_tokens (token_hash, tenant_id, connection_id, kind, expires_at) VALUES
    (p_access_hash, v.tenant_id, v_conn, 'access', p_access_expires),
    (p_refresh_hash, v.tenant_id, v_conn, 'refresh', p_refresh_expires);
  INSERT INTO audit_log (tenant_id, actor_user_id, action, target_type, target_id, after)
    VALUES (v.tenant_id, v.user_id, 'assistant.connected', 'assistant_connection', v_conn::text,
      jsonb_build_object('client', v_name, 'scopes', to_jsonb(v.scopes)));
  RETURN QUERY SELECT v_conn, v.tenant_id, v.scopes;
END
$$;

-- Rotate a refresh token. A refresh token used twice means it leaked: the connection ends.
CREATE FUNCTION lb_assistant_refresh(p_old_hash text, p_client text, p_access_hash text, p_access_expires timestamptz,
    p_refresh_hash text, p_refresh_expires timestamptz)
  RETURNS TABLE (connection_id uuid, tenant_id uuid, scopes text[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_token assistant_tokens%ROWTYPE;
  v_conn assistant_connections%ROWTYPE;
BEGIN
  SELECT t.* INTO v_token FROM assistant_tokens t WHERE t.token_hash = p_old_hash AND t.kind = 'refresh' FOR UPDATE;
  IF v_token.token_hash IS NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('app.tenant_id', v_token.tenant_id::text, true);
  SELECT c.* INTO v_conn FROM assistant_connections c WHERE c.id = v_token.connection_id;
  IF v_conn.client_id <> p_client OR v_conn.revoked_at IS NOT NULL OR v_token.expires_at <= now() THEN
    RETURN;
  END IF;
  IF v_token.used_at IS NOT NULL THEN
    UPDATE assistant_connections c SET revoked_at = now(), revoked_by = v_conn.user_id WHERE c.id = v_conn.id;
    INSERT INTO audit_log (tenant_id, actor_process, action, target_type, target_id, after)
      VALUES (v_conn.tenant_id, 'oauth', 'assistant.revoked', 'assistant_connection', v_conn.id::text,
        jsonb_build_object('reason', 'refresh_token_reused'));
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = v_conn.user_id AND m.tenant_id = v_conn.tenant_id AND m.active) THEN
    RETURN;
  END IF;
  UPDATE assistant_tokens t SET used_at = now() WHERE t.token_hash = p_old_hash;
  INSERT INTO assistant_tokens (token_hash, tenant_id, connection_id, kind, expires_at) VALUES
    (p_access_hash, v_conn.tenant_id, v_conn.id, 'access', p_access_expires),
    (p_refresh_hash, v_conn.tenant_id, v_conn.id, 'refresh', p_refresh_expires);
  RETURN QUERY SELECT v_conn.id, v_conn.tenant_id, v_conn.scopes;
END
$$;

-- The connection behind a live access token, while the connection and the membership last.
CREATE FUNCTION lb_assistant_token_find(p_hash text)
  RETURNS TABLE (connection_id uuid, user_id uuid, tenant_id uuid, client_id text, client_name text, scopes text[], expires_at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conn assistant_connections%ROWTYPE;
  v_expires timestamptz;
  v_tenant uuid;
BEGIN
  SELECT t.expires_at, t.tenant_id INTO v_expires, v_tenant FROM assistant_tokens t
  WHERE t.token_hash = p_hash AND t.kind = 'access' AND t.expires_at > now();
  IF v_expires IS NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('app.tenant_id', v_tenant::text, true);
  SELECT c.* INTO v_conn FROM assistant_tokens t JOIN assistant_connections c ON c.id = t.connection_id
  WHERE t.token_hash = p_hash AND c.revoked_at IS NULL;
  IF v_conn.id IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = v_conn.user_id AND m.tenant_id = v_conn.tenant_id AND m.active) THEN
    RETURN;
  END IF;
  IF v_conn.last_used_at IS NULL OR v_conn.last_used_at < now() - interval '1 minute' THEN
    UPDATE assistant_connections c SET last_used_at = now() WHERE c.id = v_conn.id;
  END IF;
  RETURN QUERY SELECT v_conn.id, v_conn.user_id, v_conn.tenant_id, v_conn.client_id, v_conn.client_name, v_conn.scopes, v_expires;
END
$$;

REVOKE ALL ON FUNCTION lb_oauth_client_save, lb_oauth_client_get, lb_oauth_code_create, lb_oauth_code_exchange,
  lb_assistant_refresh, lb_assistant_token_find FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_oauth_client_save, lb_oauth_client_get, lb_oauth_code_create, lb_oauth_code_exchange,
  lb_assistant_refresh, lb_assistant_token_find TO lb_app;
