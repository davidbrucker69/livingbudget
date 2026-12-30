-- 0034 BANK TWO-STEP: a session remembers whether it passed two-step sign in, so linked bank
-- data is shown only to a login that uses two-step sign in and signed in with it.

ALTER TABLE sessions ADD COLUMN mfa_passed boolean NOT NULL DEFAULT false;

-- Sessions open today for a login with two-step sign in on either passed the code step, or
-- were the session that turned it on. Count them as passed.
UPDATE sessions s SET mfa_passed = true
  WHERE EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = s.user_id AND m.enabled_at IS NOT NULL);

-- The code step starts the session already marked as passed.
CREATE OR REPLACE FUNCTION lb_mfa_challenge_finish(p_hash text, p_step bigint, p_recovery text, p_session_hash text, p_session_expires timestamptz)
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
  INSERT INTO sessions (token_hash, user_id, expires_at, mfa_passed) VALUES (p_session_hash, v_user, p_session_expires, true);
  RETURN v_user;
END
$$;

-- Turning on two-step sign in proves the second factor on this session. Every other session
-- of the login ends, so a session opened with only the password cannot stay signed in.
CREATE FUNCTION lb_session_mfa_on(p_session_hash text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := lb_user();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE sessions SET mfa_passed = true
    WHERE token_hash = p_session_hash AND user_id = v_user AND ended_at IS NULL;
  UPDATE sessions SET ended_at = now()
    WHERE user_id = v_user AND token_hash <> p_session_hash AND ended_at IS NULL;
END
$$;

-- Whether this session may see linked bank data: two-step sign in is on for the login and
-- this session passed it. Returns 'ok', 'enroll' (two-step sign in is off) or 'signin'
-- (it is on, but this session started with only the password).
CREATE FUNCTION lb_bank_mfa_state(p_session_hash text)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  v_user uuid := lb_user();
  v_on boolean;
  v_passed boolean;
BEGIN
  IF v_user IS NULL THEN
    RETURN 'signin';
  END IF;
  SELECT EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = v_user AND m.enabled_at IS NOT NULL) INTO v_on;
  IF NOT v_on THEN
    RETURN 'enroll';
  END IF;
  SELECT s.mfa_passed INTO v_passed FROM sessions s
    WHERE s.token_hash = p_session_hash AND s.user_id = v_user AND s.ended_at IS NULL AND s.expires_at > now();
  RETURN CASE WHEN v_passed THEN 'ok' ELSE 'signin' END;
END
$$;

REVOKE ALL ON FUNCTION lb_session_mfa_on, lb_bank_mfa_state FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_session_mfa_on, lb_bank_mfa_state TO lb_app;
