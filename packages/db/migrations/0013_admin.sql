-- 0013 OWNER ADMIN: a read-mostly back office for the people named in ADMIN_EMAILS.
--
-- Access: the app checks the email allowlist, then a one-time code emailed to that address
-- opens an admin session. The admin session is tied to the login's own session: signing
-- out, or that session ending, ends it too. Only SHA-256 hashes of codes and tokens are
-- stored.
--
-- Reads: every admin read is a definer function here that first checks a live admin
-- session, so the app role never gets cross-tenant table access and row level security on
-- the app's own queries is unchanged. These functions return ids, emails, names, plans and
-- statuses only: never budget figures, transactions, audit before/after values, Plaid
-- tokens or institutions, or card details (card data lives only at Stripe).
--
-- Audit: admin_audit_log is append-only and records every admin sign in, page view, lookup
-- and action. Health: cron_runs and mail_failures are small logs the scheduler and the
-- mailer write, so the back office can show when things last ran and what failed.

-- One-time sign in codes for the admin step.
CREATE TABLE admin_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  session_hash text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT admin_challenges_hash_shape CHECK (session_hash ~ '^[0-9a-f]{64}$' AND code_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX admin_challenges_user ON admin_challenges (user_id, created_at);

CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  session_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz NULL,
  CONSTRAINT admin_sessions_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$' AND session_hash ~ '^[0-9a-f]{64}$')
);

CREATE TABLE admin_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_user_id uuid NOT NULL REFERENCES users (id),
  action text NOT NULL,
  target_type text NULL,
  target_id text NULL,
  detail jsonb NULL,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_audit_action CHECK (action ~ '^[a-z][a-z0-9_.]{1,60}$'),
  CONSTRAINT admin_audit_target CHECK (target_type IS NULL OR target_type ~ '^[a-z_]{1,30}$'),
  CONSTRAINT admin_audit_target_id CHECK (target_id IS NULL OR char_length(target_id) <= 254),
  CONSTRAINT admin_audit_detail CHECK (detail IS NULL OR (jsonb_typeof(detail) = 'object' AND pg_column_size(detail) <= 2048))
);
CREATE INDEX admin_audit_at ON admin_audit_log (at);
CREATE TRIGGER admin_audit_log_insert_only BEFORE UPDATE OR DELETE ON admin_audit_log
  FOR EACH ROW EXECUTE FUNCTION lb_refuse_change();

-- One row per scheduler call: when it ran, how it went, and its counts.
CREATE TABLE cron_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job text NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL,
  outcome text NOT NULL,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text NULL,
  CONSTRAINT cron_runs_job CHECK (job ~ '^[a-z_]{1,40}$'),
  CONSTRAINT cron_runs_outcome CHECK (outcome IN ('ok', 'failed')),
  CONSTRAINT cron_runs_counts CHECK (jsonb_typeof(counts) = 'object' AND pg_column_size(counts) <= 1024),
  CONSTRAINT cron_runs_error_length CHECK (error IS NULL OR char_length(error) <= 200)
);
CREATE INDEX cron_runs_job_at ON cron_runs (job, started_at DESC);

-- Emails the mail service refused. The error only: never the recipient, subject or body.
CREATE TABLE mail_failures (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  error text NOT NULL,
  CONSTRAINT mail_failures_error_length CHECK (char_length(error) <= 200)
);
CREATE INDEX mail_failures_at ON mail_failures (at);

-- No grants and no policies: only the definers below touch these tables.
ALTER TABLE admin_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE cron_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE mail_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE admin_challenges, admin_sessions, admin_audit_log, cron_runs, mail_failures FROM PUBLIC;

-- Start the admin step for a login on one of its live sessions. At most five codes an hour;
-- a new code ends older ones. False when refused.
CREATE FUNCTION lb_admin_challenge_start(p_user uuid, p_session_hash text, p_code_hash text, p_expires timestamptz)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = p_session_hash AND s.user_id = p_user AND s.ended_at IS NULL AND s.expires_at > now()) THEN
    RETURN false;
  END IF;
  IF (SELECT count(*) FROM admin_challenges c WHERE c.user_id = p_user AND c.created_at > now() - interval '1 hour') >= 5 THEN
    RETURN false;
  END IF;
  UPDATE admin_challenges c SET used_at = now() WHERE c.user_id = p_user AND c.used_at IS NULL;
  INSERT INTO admin_challenges (user_id, session_hash, code_hash, expires_at) VALUES (p_user, p_session_hash, p_code_hash, p_expires);
  RETURN true;
END
$$;

-- Check a code. The newest open code for this login and session gets five tries. A right code
-- opens an admin session with the given token hash. Every try is in the admin audit log.
CREATE FUNCTION lb_admin_challenge_finish(p_user uuid, p_session_hash text, p_code_hash text, p_admin_hash text, p_admin_expires timestamptz)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_code text;
  v_attempts integer;
BEGIN
  SELECT c.id, c.code_hash, c.attempts INTO v_id, v_code, v_attempts FROM admin_challenges c
    WHERE c.user_id = p_user AND c.session_hash = p_session_hash AND c.used_at IS NULL AND c.expires_at > now()
    ORDER BY c.created_at DESC LIMIT 1 FOR UPDATE;
  IF v_id IS NULL OR v_attempts >= 5 THEN
    INSERT INTO admin_audit_log (admin_user_id, action) VALUES (p_user, 'admin.signin.refused');
    RETURN false;
  END IF;
  IF v_code IS DISTINCT FROM p_code_hash THEN
    UPDATE admin_challenges SET attempts = attempts + 1 WHERE id = v_id;
    INSERT INTO admin_audit_log (admin_user_id, action, detail) VALUES (p_user, 'admin.signin.wrong_code', jsonb_build_object('attempt', v_attempts + 1));
    RETURN false;
  END IF;
  UPDATE admin_challenges SET used_at = now() WHERE id = v_id;
  INSERT INTO admin_sessions (token_hash, user_id, session_hash, expires_at) VALUES (p_admin_hash, p_user, p_session_hash, p_admin_expires);
  INSERT INTO admin_audit_log (admin_user_id, action) VALUES (p_user, 'admin.signin');
  RETURN true;
END
$$;

-- The login of a live admin session whose own login session is still live, or null.
CREATE FUNCTION lb_admin_session_user(p_admin_hash text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT a.user_id FROM admin_sessions a
  JOIN sessions s ON s.token_hash = a.session_hash AND s.user_id = a.user_id AND s.ended_at IS NULL AND s.expires_at > now()
  WHERE a.token_hash = p_admin_hash AND a.ended_at IS NULL AND a.expires_at > now()
$$;

-- The same, for a request that also carries the login session (the cookie pair must match).
CREATE FUNCTION lb_admin_session_find(p_admin_hash text, p_session_hash text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT a.user_id FROM admin_sessions a
  WHERE a.token_hash = p_admin_hash AND a.session_hash = p_session_hash AND lb_admin_session_user(p_admin_hash) IS NOT NULL
$$;

-- Every admin read starts here: the admin's login id, or an error.
CREATE FUNCTION lb_admin_require(p_admin_hash text)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  v_user uuid := lb_admin_session_user(p_admin_hash);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'admin session required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN v_user;
END
$$;

CREATE FUNCTION lb_admin_session_end(p_admin_hash text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  UPDATE admin_sessions SET ended_at = now() WHERE token_hash = p_admin_hash AND ended_at IS NULL RETURNING user_id INTO v_user;
  IF v_user IS NOT NULL THEN
    INSERT INTO admin_audit_log (admin_user_id, action) VALUES (v_user, 'admin.signout');
  END IF;
END
$$;

-- One admin audit row, for the admin of a live admin session.
CREATE FUNCTION lb_admin_log(p_admin_hash text, p_action text, p_target_type text, p_target_id text, p_detail jsonb)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO admin_audit_log (admin_user_id, action, target_type, target_id, detail)
    VALUES (lb_admin_require(p_admin_hash), p_action, p_target_type, p_target_id, p_detail);
END
$$;

-- Headline counts.
CREATE FUNCTION lb_admin_overview(p_admin_hash text)
  RETURNS TABLE (users bigint, users_7d bigint, users_30d bigint, tenants_personal bigint, tenants_business bigint,
    paid_personal bigint, paid_business bigint, paid_multi bigint, plugin_pro bigint, past_due bigint, bank_linked bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT
    (SELECT count(*) FROM users),
    (SELECT count(*) FROM users WHERE created_at > now() - interval '7 days'),
    (SELECT count(*) FROM users WHERE created_at > now() - interval '30 days'),
    (SELECT count(*) FROM tenants WHERE mode = 'personal'),
    (SELECT count(*) FROM tenants WHERE mode = 'business'),
    (SELECT count(*) FROM entitlements WHERE plan = 'personal_paid' AND status IN ('active', 'past_due')),
    (SELECT count(*) FROM entitlements WHERE plan = 'business_paid' AND status IN ('active', 'past_due')),
    (SELECT count(*) FROM entitlements WHERE plan = 'business_multi' AND status IN ('active', 'past_due')),
    (SELECT count(*) FROM entitlements WHERE plan = 'plugin_pro' AND status IN ('active', 'past_due')),
    (SELECT count(*) FROM entitlements WHERE status = 'past_due'),
    (SELECT count(DISTINCT tenant_id) FROM connections WHERE status IN ('active', 'needs_relink'));
END
$$;

-- Logins, newest first, optionally matching part of an email or name.
CREATE FUNCTION lb_admin_users(p_admin_hash text, p_search text, p_limit integer)
  RETURNS TABLE (id uuid, email text, name text, created_at timestamptz, last_sign_in timestamptz, workspaces bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT u.id, u.email::text, u.name, u.created_at,
      (SELECT max(s.created_at) FROM sessions s WHERE s.user_id = u.id),
      (SELECT count(*) FROM user_tenant_memberships m WHERE m.user_id = u.id AND m.active)
    FROM users u
    WHERE v_q IS NULL OR strpos(lower(u.email::text), lower(v_q)) > 0 OR strpos(lower(coalesce(u.name, '')), lower(v_q)) > 0
    ORDER BY u.created_at DESC
    LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
END
$$;

-- One login.
CREATE FUNCTION lb_admin_user(p_admin_hash text, p_user uuid)
  RETURNS TABLE (id uuid, email text, name text, created_at timestamptz, email_confirmed_at timestamptz, last_sign_in timestamptz, live_sessions bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT u.id, u.email::text, u.name, u.created_at, u.email_confirmed_at,
      (SELECT max(s.created_at) FROM sessions s WHERE s.user_id = u.id),
      (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.ended_at IS NULL AND s.expires_at > now())
    FROM users u WHERE u.id = p_user;
END
$$;

-- Workspaces (tenants) with owner, plan, billing state, whether a bank is linked and the last
-- checkup. Optionally only one login's workspaces, or those matching part of a name or the
-- owner's email.
CREATE FUNCTION lb_admin_tenants(p_admin_hash text, p_search text, p_user uuid, p_limit integer)
  RETURNS TABLE (id uuid, name text, mode text, created_at timestamptz, owner_email text, role text,
    plan text, plan_status text, billing_interval text, stripe_status text, current_period_end timestamptz,
    cancel_at_period_end boolean, stripe_customer_id text, members bigint, bank text,
    last_checkup_at timestamptz, last_checkup_kind text, last_checkup_state text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT t.id, t.name, t.mode, t.created_at,
      (SELECT u.email::text FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = t.id AND m.active AND m.role = 'owner' ORDER BY m.created_at LIMIT 1),
      (SELECT m.role FROM user_tenant_memberships m WHERE m.tenant_id = t.id AND m.user_id = p_user AND m.active),
      e.plan, e.status, e.billing_interval, s.stripe_status, s.current_period_end, coalesce(s.cancel_at_period_end, false),
      bc.stripe_customer_id,
      (SELECT count(*) FROM user_tenant_memberships m WHERE m.tenant_id = t.id AND m.active),
      CASE
        WHEN EXISTS (SELECT 1 FROM connections c WHERE c.tenant_id = t.id AND c.status = 'needs_relink') THEN 'needs_relink'
        WHEN EXISTS (SELECT 1 FROM connections c WHERE c.tenant_id = t.id AND c.status = 'active') THEN 'yes'
        ELSE 'no'
      END,
      r.run_at, r.kind, r.model_state
    FROM tenants t
    LEFT JOIN entitlements e ON e.tenant_id = t.id
    LEFT JOIN subscriptions s ON s.tenant_id = t.id
    LEFT JOIN billing_customers bc ON bc.tenant_id = t.id
    LEFT JOIN LATERAL (SELECT rv.run_at, rv.kind, rv.model_state FROM reviews rv WHERE rv.tenant_id = t.id ORDER BY rv.run_at DESC LIMIT 1) r ON true
    WHERE (p_user IS NULL OR EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.tenant_id = t.id AND m.user_id = p_user AND m.active))
      AND (v_q IS NULL OR strpos(lower(t.name), lower(v_q)) > 0 OR EXISTS (
        SELECT 1 FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = t.id AND m.active AND strpos(lower(u.email::text), lower(v_q)) > 0))
    ORDER BY t.created_at DESC
    LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
END
$$;

-- Recent audit entries for one workspace: what happened, by whom, when. The before and after
-- values are left out, since they can hold budget figures.
CREATE FUNCTION lb_admin_tenant_audit(p_admin_hash text, p_tenant uuid, p_limit integer)
  RETURNS TABLE (at timestamptz, action text, target_type text, actor text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT a.at, a.action, a.target_type, coalesce(u.email::text, a.actor_process)
    FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE a.tenant_id = p_tenant
    ORDER BY a.at DESC, a.id DESC
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 200);
END
$$;

-- System health in one row.
CREATE FUNCTION lb_admin_health(p_admin_hash text)
  RETURNS TABLE (stripe_last_event_at timestamptz, stripe_events_24h bigint,
    banks_active bigint, banks_needs_relink bigint, banks_with_error bigint, banks_oldest_sync_at timestamptz,
    mail_failures_24h bigint, mail_last_failure_at timestamptz, mail_last_error text,
    checkups_24h bigint, checkups_failed_24h bigint, scheduled_on bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT
    (SELECT max(b.received_at) FROM billing_events b),
    (SELECT count(*) FROM billing_events b WHERE b.received_at > now() - interval '24 hours'),
    (SELECT count(*) FROM connections c WHERE c.status = 'active'),
    (SELECT count(*) FROM connections c WHERE c.status = 'needs_relink'),
    (SELECT count(*) FROM connections c WHERE c.status <> 'removed' AND c.last_error IS NOT NULL),
    (SELECT min(c.last_sync_at) FROM connections c WHERE c.status = 'active'),
    (SELECT count(*) FROM mail_failures f WHERE f.at > now() - interval '24 hours'),
    (SELECT max(f.at) FROM mail_failures f),
    (SELECT f.error FROM mail_failures f ORDER BY f.at DESC LIMIT 1),
    (SELECT count(*) FROM reviews r WHERE r.run_at > now() - interval '24 hours'),
    (SELECT count(*) FROM reviews r WHERE r.run_at > now() - interval '24 hours' AND r.model_state = 'failed'),
    (SELECT count(*) FROM review_settings rs WHERE rs.live_on);
END
$$;

CREATE FUNCTION lb_admin_cron_runs(p_admin_hash text, p_limit integer)
  RETURNS TABLE (job text, started_at timestamptz, finished_at timestamptz, outcome text, counts jsonb, error text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT c.job, c.started_at, c.finished_at, c.outcome, c.counts, c.error FROM cron_runs c
    ORDER BY c.started_at DESC LIMIT least(greatest(coalesce(p_limit, 20), 1), 200);
END
$$;

CREATE FUNCTION lb_admin_audit(p_admin_hash text, p_limit integer)
  RETURNS TABLE (at timestamptz, admin_email text, action text, target_type text, target_id text, detail jsonb)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT a.at, u.email::text, a.action, a.target_type, a.target_id, a.detail
    FROM admin_audit_log a JOIN users u ON u.id = a.admin_user_id
    ORDER BY a.at DESC, a.id DESC LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
END
$$;

-- Written by the scheduler and the mailer. Old rows are trimmed as new ones come in.
CREATE FUNCTION lb_cron_run_record(p_job text, p_started timestamptz, p_finished timestamptz, p_outcome text, p_counts jsonb, p_error text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO cron_runs (job, started_at, finished_at, outcome, counts, error)
    VALUES (p_job, p_started, p_finished, p_outcome, coalesce(p_counts, '{}'::jsonb), left(p_error, 200));
  DELETE FROM cron_runs WHERE started_at < now() - interval '30 days';
END
$$;

CREATE FUNCTION lb_mail_failure_record(p_error text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO mail_failures (error) VALUES (left(coalesce(nullif(btrim(p_error), ''), 'error'), 200));
  DELETE FROM mail_failures WHERE at < now() - interval '30 days';
END
$$;

REVOKE ALL ON FUNCTION lb_admin_challenge_start, lb_admin_challenge_finish, lb_admin_session_user, lb_admin_session_find,
  lb_admin_require, lb_admin_session_end, lb_admin_log, lb_admin_overview, lb_admin_users, lb_admin_user, lb_admin_tenants,
  lb_admin_tenant_audit, lb_admin_health, lb_admin_cron_runs, lb_admin_audit, lb_cron_run_record, lb_mail_failure_record FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_challenge_start, lb_admin_challenge_finish, lb_admin_session_find,
  lb_admin_session_end, lb_admin_log, lb_admin_overview, lb_admin_users, lb_admin_user, lb_admin_tenants,
  lb_admin_tenant_audit, lb_admin_health, lb_admin_cron_runs, lb_admin_audit, lb_cron_run_record, lb_mail_failure_record TO lb_app;
