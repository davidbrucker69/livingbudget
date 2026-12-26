-- 0028 ADMIN BY EMAILED CODE ONLY: open /admin, type an admin email, get a one-time code,
-- enter it, and you are in. No user account, password or normal sign in is needed.
--
-- The admin step is now tied to the browser that asked for the code (a random browser token
-- in a short lived cookie) instead of a login session. An admin email with no users row gets
-- one with no password, used only to name the admin in the audit log. The admin session
-- lives on its own: it no longer ends when a normal login session ends. Only SHA-256 hashes
-- of codes, browser tokens and admin tokens are stored.

ALTER TABLE admin_challenges ADD COLUMN email citext NULL;
ALTER TABLE admin_challenges ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE admin_challenges ALTER COLUMN session_hash DROP NOT NULL;
-- Browser bound challenges (new) or login session bound ones (old), never neither.
ALTER TABLE admin_challenges ADD CONSTRAINT admin_challenges_owner CHECK (email IS NOT NULL OR (user_id IS NOT NULL AND session_hash IS NOT NULL));
CREATE INDEX admin_challenges_email ON admin_challenges (email, created_at);

-- Code requests, counted for every email typed (admin or not), so the limit never shows
-- which emails are admin. Emails and addresses are kept only as SHA-256, for a day.
CREATE TABLE admin_code_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_hash text NOT NULL,
  ip_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX admin_code_requests_email ON admin_code_requests (email_hash, created_at);
CREATE INDEX admin_code_requests_ip ON admin_code_requests (ip_hash, created_at) WHERE ip_hash IS NOT NULL;
ALTER TABLE admin_code_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE admin_code_requests FROM PUBLIC;

-- Count a request: at most 5 per email and 20 per internet address in 15 minutes.
CREATE FUNCTION lb_admin_code_request(p_email text, p_ip text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text := lb_sign_in_key(p_email);
  v_ip text := lb_sign_in_key(NULLIF(btrim(p_ip), ''));
  v_since timestamptz := clock_timestamp() - interval '15 minutes';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('admin_code_email:' || v_email, 0));
  IF v_ip IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('admin_code_ip:' || v_ip, 0));
  END IF;
  DELETE FROM admin_code_requests a WHERE a.created_at < clock_timestamp() - interval '1 day';
  IF (SELECT count(*) FROM admin_code_requests a WHERE a.email_hash = v_email AND a.created_at > v_since) >= 5 THEN
    RETURN false;
  END IF;
  IF v_ip IS NOT NULL AND (SELECT count(*) FROM admin_code_requests a WHERE a.ip_hash = v_ip AND a.created_at > v_since) >= 20 THEN
    RETURN false;
  END IF;
  INSERT INTO admin_code_requests (email_hash, ip_hash) VALUES (v_email, v_ip);
  RETURN true;
END
$$;

-- The users row that stands for an admin email, made (with no password) when there is none.
CREATE FUNCTION lb_admin_email_user(p_email citext)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT u.id INTO v_id FROM users u WHERE u.email = p_email AND u.deleted_at IS NULL;
  IF v_id IS NULL THEN
    INSERT INTO users (email, email_confirmed_at) VALUES (p_email, now())
      ON CONFLICT (email) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      SELECT u.id INTO v_id FROM users u WHERE u.email = p_email AND u.deleted_at IS NULL;
    END IF;
  END IF;
  RETURN v_id;
END
$$;

-- Store a new code for an admin email and browser. At most five codes an hour per email; a
-- new code ends older ones for that email. p_user is the admin's users row, for the audit.
CREATE FUNCTION lb_admin_email_challenge_start(p_email citext, p_user uuid, p_browser_hash text, p_code_hash text, p_expires timestamptz)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('admin_challenge:' || p_email::text, 0));
  IF (SELECT count(*) FROM admin_challenges c WHERE c.email = p_email AND c.created_at > now() - interval '1 hour') >= 5 THEN
    RETURN false;
  END IF;
  UPDATE admin_challenges c SET used_at = now() WHERE c.email = p_email AND c.used_at IS NULL;
  INSERT INTO admin_challenges (email, user_id, session_hash, code_hash, expires_at)
    VALUES (p_email, p_user, p_browser_hash, p_code_hash, p_expires);
  RETURN true;
END
$$;

-- Check a code. The newest open code for this email and browser gets five tries. A right code
-- opens an admin session with the given token hash. Returns the admin's users row, or null.
CREATE FUNCTION lb_admin_email_challenge_finish(p_email citext, p_browser_hash text, p_code_hash text, p_admin_hash text, p_admin_expires timestamptz)
  RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_user uuid;
  v_code text;
  v_attempts integer;
BEGIN
  SELECT c.id, c.user_id, c.code_hash, c.attempts INTO v_id, v_user, v_code, v_attempts FROM admin_challenges c
    WHERE c.email = p_email AND c.session_hash = p_browser_hash AND c.used_at IS NULL AND c.expires_at > now()
    ORDER BY c.created_at DESC LIMIT 1 FOR UPDATE;
  IF v_id IS NULL OR v_user IS NULL THEN
    RETURN NULL;
  END IF;
  IF v_attempts >= 5 THEN
    INSERT INTO admin_audit_log (admin_user_id, action) VALUES (v_user, 'admin.signin.refused');
    RETURN NULL;
  END IF;
  IF v_code IS DISTINCT FROM p_code_hash THEN
    UPDATE admin_challenges SET attempts = attempts + 1 WHERE id = v_id;
    INSERT INTO admin_audit_log (admin_user_id, action, detail) VALUES (v_user, 'admin.signin.wrong_code', jsonb_build_object('attempt', v_attempts + 1));
    RETURN NULL;
  END IF;
  UPDATE admin_challenges SET used_at = now() WHERE id = v_id;
  INSERT INTO admin_sessions (token_hash, user_id, session_hash, expires_at, by_code) VALUES (p_admin_hash, v_user, p_browser_hash, p_admin_expires, true);
  INSERT INTO admin_audit_log (admin_user_id, action) VALUES (v_user, 'admin.signin');
  RETURN v_user;
END
$$;

-- Admin sessions opened by the emailed code alone stand on their own (by_code). Older ones,
-- opened from a normal login, still end with that login session.
ALTER TABLE admin_sessions ADD COLUMN by_code boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION lb_admin_session_user(p_admin_hash text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT a.user_id FROM admin_sessions a
  JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
  WHERE a.token_hash = p_admin_hash AND a.ended_at IS NULL AND a.expires_at > now()
    AND (a.by_code OR EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = a.session_hash AND s.user_id = a.user_id AND s.ended_at IS NULL AND s.expires_at > now()))
$$;

-- The admin's login id and email for a live admin session, or no row.
CREATE FUNCTION lb_admin_session_who(p_admin_hash text)
  RETURNS TABLE (user_id uuid, email text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT a.user_id, u.email::text FROM admin_sessions a
  JOIN users u ON u.id = a.user_id AND u.deleted_at IS NULL
  WHERE a.token_hash = p_admin_hash AND lb_admin_session_user(p_admin_hash) IS NOT NULL
$$;

REVOKE ALL ON FUNCTION lb_admin_code_request, lb_admin_email_user, lb_admin_email_challenge_start, lb_admin_email_challenge_finish, lb_admin_session_who FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_code_request, lb_admin_email_user, lb_admin_email_challenge_start, lb_admin_email_challenge_finish, lb_admin_session_who TO lb_app;
