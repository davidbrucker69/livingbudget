-- 0007 EMAIL: password reset links and who hears about a scheduled checkup.
--
-- A reset link is a random token; only its SHA-256 is stored. It lasts one hour, works once,
-- and a newer link ends older ones. Using it sets the new password and ends every session.

CREATE TABLE password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz NULL,
  CONSTRAINT password_resets_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX password_resets_user ON password_resets (user_id);
-- No grant and no policy: only the definers below touch it.
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;

-- Start a reset for an email. Returns the login's name and email when one exists, else
-- nothing; the caller answers the same either way. At most five links an hour per login.
CREATE FUNCTION lb_password_reset_start(p_email citext, p_hash text, p_expires timestamptz)
  RETURNS TABLE (email text, name text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  SELECT id INTO v_user FROM users u WHERE u.email = p_email;
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  IF (SELECT count(*) FROM password_resets r WHERE r.user_id = v_user AND r.created_at > now() - interval '1 hour') >= 5 THEN
    RETURN;
  END IF;
  UPDATE password_resets r SET used_at = now() WHERE r.user_id = v_user AND r.used_at IS NULL;
  INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (p_hash, v_user, p_expires);
  RETURN QUERY SELECT u.email::text, u.name FROM users u WHERE u.id = v_user;
END
$$;

-- Use a reset link: true when it was good and the password is set.
CREATE FUNCTION lb_password_reset_finish(p_hash text, p_password_hash text)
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
  RETURN true;
END
$$;

-- Who hears that a scheduled checkup is ready: the tenant's active owners, co-owners and
-- editors. Emails only, for the tenant the caller is already inside.
CREATE FUNCTION lb_checkup_recipients()
  RETURNS TABLE (email text, name text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT u.email::text, u.name FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
  WHERE m.tenant_id = lb_tenant() AND m.active AND m.role IN ('owner', 'co_owner', 'editor')
  ORDER BY u.email
$$;

REVOKE ALL ON FUNCTION lb_password_reset_start, lb_password_reset_finish, lb_checkup_recipients FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_password_reset_start, lb_password_reset_finish, lb_checkup_recipients TO lb_app;
