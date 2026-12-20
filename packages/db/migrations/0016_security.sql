-- 0016 SECURITY BASICS: email confirmation, change of email, and two-step sign in.
--
-- Email links (confirm this email, move the login to a new email) are random tokens; only the
-- SHA-256 is stored. They last 24 hours, work once, and a newer link of the same kind ends
-- the older one. At most five an hour per login.
--
-- Two-step sign in uses an authenticator app (time-based one-time codes, RFC 6238). The
-- shared secret is sealed with LB_SEAL_KEY like bank tokens. Ten one-time recovery codes are
-- kept as SHA-256 hashes. After the password is right, a short sign in challenge (10 minutes,
-- 5 tries) waits for the code before any session starts.

CREATE TABLE email_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL,
  email citext NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT email_tokens_kind CHECK (kind IN ('confirm', 'change')),
  CONSTRAINT email_tokens_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT email_tokens_email_shape CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254)
);
CREATE INDEX email_tokens_user ON email_tokens (user_id, created_at);
-- No grant and no policy: only the definers below touch it.
ALTER TABLE email_tokens ENABLE ROW LEVEL SECURITY;

-- Start an email link for the signed in login. 'confirm' is for the login's own email;
-- 'change' is for a new one. Returns 'ok', 'taken' (another login has that email),
-- 'same' (it is already the login's email) or 'limit'.
CREATE FUNCTION lb_email_token_start(p_hash text, p_kind text, p_email citext, p_expires timestamptz)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := lb_user();
  v_now citext;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT u.email INTO v_now FROM users u WHERE u.id = v_user;
  IF p_kind = 'confirm' AND p_email IS DISTINCT FROM v_now THEN
    RAISE EXCEPTION 'confirm is for the login''s own email' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_kind = 'change' THEN
    IF p_email = v_now THEN
      RETURN 'same';
    END IF;
    IF EXISTS (SELECT 1 FROM users u WHERE u.email = p_email) THEN
      RETURN 'taken';
    END IF;
  END IF;
  IF (SELECT count(*) FROM email_tokens t WHERE t.user_id = v_user AND t.created_at > now() - interval '1 hour') >= 5 THEN
    RETURN 'limit';
  END IF;
  UPDATE email_tokens t SET used_at = now() WHERE t.user_id = v_user AND t.kind = p_kind AND t.used_at IS NULL;
  INSERT INTO email_tokens (token_hash, user_id, kind, email, expires_at) VALUES (p_hash, v_user, p_kind, p_email, p_expires);
  RETURN 'ok';
END
$$;

-- Use an email link. Works signed in or not: the link itself is the proof. Returns the kind,
-- the email it confirmed and, for a change, the old email, or nothing for a bad link.
CREATE FUNCTION lb_email_token_finish(p_hash text)
  RETURNS TABLE (kind text, email text, old_email text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tok email_tokens%ROWTYPE;
  v_old citext;
BEGIN
  UPDATE email_tokens t SET used_at = now()
    WHERE t.token_hash = p_hash AND t.used_at IS NULL AND t.expires_at > now()
    RETURNING t.* INTO v_tok;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM set_config('app.user_id', v_tok.user_id::text, true);
  SELECT u.email INTO v_old FROM users u WHERE u.id = v_tok.user_id;
  IF v_tok.kind = 'confirm' THEN
    -- A link for an email the login has since left confirms nothing.
    IF v_old IS DISTINCT FROM v_tok.email THEN
      RETURN;
    END IF;
    UPDATE users SET email_confirmed_at = now() WHERE id = v_tok.user_id;
    RETURN QUERY SELECT 'confirm'::text, v_tok.email::text, NULL::text;
  ELSE
    IF EXISTS (SELECT 1 FROM users u WHERE u.email = v_tok.email AND u.id <> v_tok.user_id) THEN
      RETURN;
    END IF;
    UPDATE users SET email = v_tok.email, email_confirmed_at = now() WHERE id = v_tok.user_id;
    -- Open invites follow the person only by the email they were sent to; nothing to move.
    RETURN QUERY SELECT 'change'::text, v_tok.email::text, v_old::text;
  END IF;
END
$$;

-- Two-step sign in settings for one login, private to that login.
CREATE TABLE user_mfa (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  sealed_secret text NOT NULL,
  enabled_at timestamptz NULL,
  recovery_hashes text[] NOT NULL DEFAULT '{}',
  last_step bigint NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER user_mfa_touch BEFORE UPDATE ON user_mfa FOR EACH ROW EXECUTE FUNCTION lb_touch();
ALTER TABLE user_mfa ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_mfa FORCE ROW LEVEL SECURITY;
CREATE POLICY user_mfa_self ON user_mfa USING (user_id = lb_user()) WITH CHECK (user_id = lb_user());
GRANT SELECT, INSERT, UPDATE, DELETE ON user_mfa TO lb_app;

CREATE TABLE mfa_challenges (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  used_at timestamptz NULL,
  CONSTRAINT mfa_challenges_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX mfa_challenges_user ON mfa_challenges (user_id);
ALTER TABLE mfa_challenges ENABLE ROW LEVEL SECURITY;

-- Whether a login whose password was just checked needs a code. Called before any session.
CREATE FUNCTION lb_mfa_required(p_user uuid)
  RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = p_user AND m.enabled_at IS NOT NULL)
$$;

-- Start the code step for a login the caller has just verified by password.
CREATE FUNCTION lb_mfa_challenge_start(p_hash text, p_user uuid, p_expires timestamptz)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO mfa_challenges (token_hash, user_id, expires_at) VALUES (p_hash, p_user, p_expires)
$$;

-- Read a live challenge, counting the try. Nothing once it is used, expired or past 5 tries.
CREATE FUNCTION lb_mfa_challenge_try(p_hash text)
  RETURNS TABLE (user_id uuid, sealed_secret text, recovery_hashes text[], last_step bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  UPDATE mfa_challenges c SET attempts = c.attempts + 1
    WHERE c.token_hash = p_hash AND c.used_at IS NULL AND c.expires_at > now() AND c.attempts < 5
    RETURNING c.user_id INTO v_user;
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT m.user_id, m.sealed_secret, m.recovery_hashes, m.last_step
    FROM user_mfa m WHERE m.user_id = v_user AND m.enabled_at IS NOT NULL;
END
$$;

-- Finish a challenge with a good code: record the code's time step (so it cannot be used
-- twice) or drop the recovery code used, then start the session.
CREATE FUNCTION lb_mfa_challenge_finish(p_hash text, p_step bigint, p_recovery text, p_session_hash text, p_session_expires timestamptz)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  UPDATE mfa_challenges c SET used_at = now()
    WHERE c.token_hash = p_hash AND c.used_at IS NULL AND c.expires_at > now()
    RETURNING c.user_id INTO v_user;
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_step IS NOT NULL THEN
    UPDATE user_mfa SET last_step = p_step WHERE user_id = v_user AND (last_step IS NULL OR last_step < p_step);
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  ELSE
    UPDATE user_mfa SET recovery_hashes = array_remove(recovery_hashes, p_recovery)
      WHERE user_id = v_user AND p_recovery = ANY (recovery_hashes);
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  END IF;
  INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (p_session_hash, v_user, p_session_expires);
  RETURN v_user;
END
$$;

REVOKE ALL ON FUNCTION lb_email_token_start, lb_email_token_finish, lb_mfa_required, lb_mfa_challenge_start, lb_mfa_challenge_try, lb_mfa_challenge_finish FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_email_token_start, lb_email_token_finish, lb_mfa_required, lb_mfa_challenge_start, lb_mfa_challenge_try, lb_mfa_challenge_finish TO lb_app;

-- Deleting a login also drops its two-step settings and ends its open email links.
CREATE OR REPLACE FUNCTION lb_user_scrub()
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := lb_user();
  v_email text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = v_user AND m.role = 'owner' AND m.active) THEN
    RAISE EXCEPTION 'close owned budgets first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT u.email::text INTO v_email FROM users u WHERE u.id = v_user;
  UPDATE user_tenant_memberships SET active = false WHERE user_id = v_user AND active;
  UPDATE assistant_connections SET revoked_at = now(), revoked_by = v_user WHERE user_id = v_user AND revoked_at IS NULL;
  UPDATE invitations SET revoked_at = now() WHERE email = v_email AND accepted_at IS NULL AND revoked_at IS NULL;
  UPDATE password_resets SET used_at = now() WHERE user_id = v_user AND used_at IS NULL;
  DELETE FROM signup_interests WHERE user_id = v_user;
  DELETE FROM user_mfa WHERE user_id = v_user;
  UPDATE email_tokens SET used_at = now() WHERE user_id = v_user AND used_at IS NULL;
  UPDATE mfa_challenges SET used_at = now() WHERE user_id = v_user AND used_at IS NULL;
  UPDATE sessions SET ended_at = now() WHERE user_id = v_user AND ended_at IS NULL;
  UPDATE admin_sessions SET ended_at = now() WHERE user_id = v_user AND ended_at IS NULL;
  UPDATE users SET email = 'deleted-' || v_user::text || '@deleted.invalid', name = NULL, password_hash = NULL,
    email_confirmed_at = NULL, deleted_at = now()
    WHERE id = v_user;
  RETURN v_email;
END
$$;

