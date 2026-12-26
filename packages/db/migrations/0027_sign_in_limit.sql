-- 0027 SIGN IN LIMIT: slow down password guessing.
--
-- Each password try is counted before the password is checked, so many tries at once cannot
-- slip past. A right password clears that email's count, and so does a password reset. The
-- defaults (not in the spec): 10 tries for one email, or 50 from one internet address, in 15
-- minutes. An email with no login is counted the same way, so the answer never shows which
-- emails have one. Emails and addresses are kept only as SHA-256 and are dropped after a day.

CREATE TABLE sign_in_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_hash text NOT NULL,
  ip_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sign_in_attempts_email ON sign_in_attempts (email_hash, created_at);
CREATE INDEX sign_in_attempts_ip ON sign_in_attempts (ip_hash, created_at) WHERE ip_hash IS NOT NULL;
CREATE INDEX sign_in_attempts_created ON sign_in_attempts (created_at);
-- No grant and no policy: only the definers below touch it.
ALTER TABLE sign_in_attempts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION lb_sign_in_key(p_value text)
  RETURNS text
  LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(lower(btrim(p_value)), 'UTF8')), 'hex')
$$;

-- Count a try and say whether the password may be checked. A refused try is not counted, so
-- the wait ends 15 minutes after the tries that caused it.
CREATE FUNCTION lb_sign_in_try(p_email text, p_ip text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text := lb_sign_in_key(p_email);
  v_ip text := lb_sign_in_key(NULLIF(btrim(p_ip), ''));
  v_since timestamptz := clock_timestamp() - interval '15 minutes';
BEGIN
  -- Tries for one email, and from one address, take turns. Always email first.
  PERFORM pg_advisory_xact_lock(hashtextextended('sign_in_email:' || v_email, 0));
  IF v_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('sign_in_ip:' || v_ip, 0));
  END IF;
  DELETE FROM sign_in_attempts a WHERE a.created_at < clock_timestamp() - interval '1 day';
  IF (SELECT count(*) FROM sign_in_attempts a WHERE a.email_hash = v_email AND a.created_at > v_since) >= 10 THEN
    RETURN false;
  END IF;
  IF v_ip IS NOT NULL AND (SELECT count(*) FROM sign_in_attempts a WHERE a.ip_hash = v_ip AND a.created_at > v_since) >= 50 THEN
    RETURN false;
  END IF;
  INSERT INTO sign_in_attempts (email_hash, ip_hash) VALUES (v_email, v_ip);
  RETURN true;
END
$$;

-- The password was right: forget the tries for that email.
CREATE FUNCTION lb_sign_in_clear(p_email text)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM sign_in_attempts a WHERE a.email_hash = lb_sign_in_key(p_email)
$$;

REVOKE ALL ON FUNCTION lb_sign_in_key, lb_sign_in_try, lb_sign_in_clear FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_sign_in_try, lb_sign_in_clear TO lb_app;

-- As in 0007, and a reset also ends the wait, so a person locked out can get back in.
CREATE OR REPLACE FUNCTION lb_password_reset_finish(p_hash text, p_password_hash text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  UPDATE password_resets r SET used_at = now()
    WHERE r.token_hash = p_hash AND r.used_at IS NULL AND r.expires_at > now()
    RETURNING r.user_id INTO v_user;
  IF v_user IS NULL THEN
    RETURN false;
  END IF;
  -- Users and sessions keep row level security even for the owner.
  PERFORM set_config('app.user_id', v_user::text, true);
  UPDATE users SET password_hash = p_password_hash WHERE id = v_user;
  UPDATE sessions SET ended_at = now() WHERE user_id = v_user AND ended_at IS NULL;
  PERFORM lb_sign_in_clear((SELECT u.email::text FROM users u WHERE u.id = v_user));
  RETURN true;
END
$$;
