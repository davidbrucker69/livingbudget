-- 0001 FOUNDATION: tenants, logins, memberships, sessions, entitlements, data consent,
-- usage events and the append-only audit log, plus the helpers every later migration uses.
--
-- Rules for every migration in this folder:
-- - Hand-written, numbered, additive. Never edit a migration that has shipped.
-- - Every domain table carries tenant_id and goes through lb_tenant_table(), which turns on
--   row level security keyed to the app.tenant_id session setting and grants the app role
--   SELECT, INSERT and UPDATE only. Nothing grants the app role DELETE.
-- - Money is bigint cents. Rates are numeric or exact fractions.
--
-- The app connects as lb_app, which owns nothing, so RLS always applies to it.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lb_app') THEN
    CREATE ROLE lb_app NOLOGIN;
  END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS citext;

-- The tenant and login of the current transaction, set with SET LOCAL by withTenant().
CREATE FUNCTION lb_tenant() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
CREATE FUNCTION lb_user() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

-- Row level security, the tenant policy and the app grants for one tenant table.
CREATE FUNCTION lb_tenant_table(t regclass, insert_only boolean DEFAULT false) RETURNS void
  LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
  EXECUTE format(
    'CREATE POLICY tenant_isolation ON %s USING (tenant_id = lb_tenant()) WITH CHECK (tenant_id = lb_tenant())',
    t);
  IF insert_only THEN
    EXECUTE format('GRANT SELECT, INSERT ON %s TO lb_app', t);
  ELSE
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %s TO lb_app', t);
  END IF;
END
$$;

-- Refuses UPDATE and DELETE on insert-only tables, for every role including the owner.
CREATE FUNCTION lb_refuse_change() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE FUNCTION lb_touch() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;

-- Tenants: the billing and isolation boundary. A household, a business account or a partner.
CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL,
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'America/Chicago',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenants_mode CHECK (mode IN ('personal', 'business', 'partner')),
  CONSTRAINT tenants_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)
);
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_self ON tenants USING (id = lb_tenant()) WITH CHECK (id = lb_tenant());
GRANT SELECT, UPDATE ON tenants TO lb_app;

-- Logins. One human, global across tenants. The app sees only its own row; sign in and sign
-- up go through the definer functions below.
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  name text NULL,
  password_hash text NULL,
  email_confirmed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_shape CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254),
  CONSTRAINT users_name_length CHECK (name IS NULL OR char_length(name) <= 120)
);
CREATE TRIGGER users_touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION lb_touch();
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY user_self ON users USING (id = lb_user()) WITH CHECK (id = lb_user());
GRANT SELECT, UPDATE (name, password_hash, email_confirmed_at) ON users TO lb_app;

-- One login, many tenants, each with its own role (Dave, 12/17/2026: keeps a later firm plan
-- a matter of UI). Readable by the tenant, and by the login itself to list its tenants.
CREATE TABLE user_tenant_memberships (
  user_id uuid NOT NULL REFERENCES users (id),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  role text NOT NULL,
  -- Optional limits to some categories or accounts: {"categories": [...], "accounts": [...]}.
  scope jsonb NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id),
  CONSTRAINT memberships_role CHECK (role IN ('owner', 'co_owner', 'editor', 'contributor', 'viewer')),
  CONSTRAINT memberships_scope CHECK (scope IS NULL OR jsonb_typeof(scope) = 'object')
);
CREATE INDEX memberships_tenant ON user_tenant_memberships (tenant_id);
CREATE TRIGGER memberships_touch BEFORE UPDATE ON user_tenant_memberships
  FOR EACH ROW EXECUTE FUNCTION lb_touch();
ALTER TABLE user_tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_tenant_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_tenant ON user_tenant_memberships
  USING (tenant_id = lb_tenant() OR user_id = lb_user())
  WITH CHECK (tenant_id = lb_tenant());
GRANT SELECT, INSERT, UPDATE ON user_tenant_memberships TO lb_app;

-- Sessions: only the sha256 of the token is stored. Reached through definer functions.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  tenant_id uuid NULL REFERENCES tenants (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz NULL,
  CONSTRAINT sessions_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX sessions_user ON sessions (user_id);
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY session_self ON sessions USING (user_id = lb_user()) WITH CHECK (user_id = lb_user());
GRANT SELECT, UPDATE (tenant_id, last_seen_at, ended_at) ON sessions TO lb_app;

-- Sign up: a new login. Returns its id, or null when the email is taken (the caller answers
-- the same either way).
CREATE FUNCTION lb_sign_up(p_email citext, p_name text, p_password_hash text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO users (email, name, password_hash) VALUES (p_email, p_name, p_password_hash)
  ON CONFLICT (email) DO NOTHING RETURNING id INTO v_id;
  RETURN v_id;
END
$$;

-- Sign in lookup: the login's id and password hash for an email, or nothing.
CREATE FUNCTION lb_sign_in_lookup(p_email citext)
  RETURNS TABLE (user_id uuid, password_hash text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT id, password_hash FROM users WHERE email = p_email
$$;

-- Start a session for a login the caller has just verified.
CREATE FUNCTION lb_session_start(p_token_hash text, p_user uuid, p_expires timestamptz)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (p_token_hash, p_user, p_expires)
$$;

-- Resolve a live session by its token hash.
CREATE FUNCTION lb_session_find(p_token_hash text)
  RETURNS TABLE (user_id uuid, tenant_id uuid, expires_at timestamptz)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT user_id, tenant_id, expires_at FROM sessions
  WHERE token_hash = p_token_hash AND ended_at IS NULL AND expires_at > now()
$$;

-- Create a tenant with its first owner. Runs as definer because the tenant does not exist
-- yet when the caller asks.
CREATE FUNCTION lb_tenant_create(p_user uuid, p_mode text, p_name text, p_timezone text)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_user IS DISTINCT FROM lb_user() THEN
    RAISE EXCEPTION 'tenant create for another login' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO tenants (mode, name, timezone) VALUES (p_mode, p_name, coalesce(p_timezone, 'America/Chicago'))
    RETURNING id INTO v_id;
  INSERT INTO user_tenant_memberships (user_id, tenant_id, role) VALUES (p_user, v_id, 'owner');
  INSERT INTO entitlements (tenant_id, plan, status) VALUES (v_id, 'free', 'active');
  RETURN v_id;
END
$$;

REVOKE ALL ON FUNCTION lb_sign_up, lb_sign_in_lookup, lb_session_start, lb_session_find, lb_tenant_create FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_sign_up, lb_sign_in_lookup, lb_session_start, lb_session_find, lb_tenant_create TO lb_app;

-- Entitlements: the only source of truth for gating. One row per tenant. Billing webhooks
-- (Phase 2) update it; the app reads it.
CREATE TABLE entitlements (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  plan text NOT NULL DEFAULT 'free',
  billing_interval text NULL,
  status text NOT NULL DEFAULT 'active',
  linked_account_limit integer NOT NULL DEFAULT 0,
  extra_linked_accounts integer NOT NULL DEFAULT 0,
  features jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT entitlements_plan CHECK (plan IN ('free', 'personal_paid', 'business_paid', 'business_multi', 'plugin_pro', 'partner')),
  CONSTRAINT entitlements_interval CHECK (billing_interval IS NULL OR billing_interval IN ('month', 'year')),
  CONSTRAINT entitlements_status CHECK (status IN ('active', 'past_due', 'canceled', 'paused')),
  CONSTRAINT entitlements_counts CHECK (linked_account_limit >= 0 AND extra_linked_accounts >= 0),
  CONSTRAINT entitlements_features CHECK (jsonb_typeof(features) = 'object')
);
CREATE TRIGGER entitlements_touch BEFORE UPDATE ON entitlements FOR EACH ROW EXECUTE FUNCTION lb_touch();
ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE entitlements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON entitlements USING (tenant_id = lb_tenant());
-- The app only reads entitlements; billing writes them as the owner role.
GRANT SELECT ON entitlements TO lb_app;

-- Per tenant feature switch. While off, the server answers not found for the feature's routes.
CREATE TABLE feature_switches (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  feature text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, feature),
  CONSTRAINT feature_switches_feature CHECK (feature ~ '^[a-z_]{1,40}$')
);
SELECT lb_tenant_table('feature_switches');

-- Terms and data consent. Free is free forever, and usage data is collected (Dave,
-- 12/17/2026). The owner agrees to the terms at sign up; data_sharing records whether the
-- tenant's figures may go into anonymous aggregates.
CREATE TABLE terms_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NOT NULL REFERENCES users (id),
  terms_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT terms_version_shape CHECK (terms_version ~ '^\d{4}-\d{2}-\d{2}$')
);
SELECT lb_tenant_table('terms_acceptances', true);
CREATE TRIGGER terms_acceptances_insert_only BEFORE UPDATE OR DELETE ON terms_acceptances
  FOR EACH ROW EXECUTE FUNCTION lb_refuse_change();

CREATE TABLE data_sharing (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  anonymous_aggregates boolean NOT NULL DEFAULT true,
  changed_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
SELECT lb_tenant_table('data_sharing');

-- Product usage events (what was used, not the user's money data): event name, a small set
-- of properties, when. Never amounts, payees, account numbers or free text.
CREATE TABLE usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NULL REFERENCES users (id),
  event text NOT NULL,
  props jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usage_events_event CHECK (event ~ '^[a-z][a-z0-9_.]{1,60}$'),
  CONSTRAINT usage_events_props CHECK (jsonb_typeof(props) = 'object' AND pg_column_size(props) <= 2048)
);
CREATE INDEX usage_events_tenant_at ON usage_events (tenant_id, at);
SELECT lb_tenant_table('usage_events', true);
GRANT USAGE ON SEQUENCE usage_events_id_seq TO lb_app;

-- Append-only audit log: every decision, version, lock change and entitlement change.
CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  actor_user_id uuid NULL REFERENCES users (id),
  actor_process text NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NULL,
  before jsonb NULL,
  after jsonb NULL,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_actor CHECK (actor_user_id IS NOT NULL OR actor_process IS NOT NULL),
  CONSTRAINT audit_action CHECK (action ~ '^[a-z][a-z0-9_.]{1,60}$')
);
CREATE INDEX audit_log_tenant_at ON audit_log (tenant_id, at);
SELECT lb_tenant_table('audit_log', true);
GRANT USAGE ON SEQUENCE audit_log_id_seq TO lb_app;
CREATE TRIGGER audit_log_insert_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION lb_refuse_change();
