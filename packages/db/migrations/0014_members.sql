-- 0014 MEMBERS: invite a partner, family member or teammate into a budget.
--
-- An owner or co-owner invites an email with a role (co-owner, editor, contributor or
-- viewer). The invite is a random link; only its SHA-256 is stored. It lasts 7 days, works
-- once, can be withdrawn, and only a login with the invited email can take it (default
-- chosen here: the link is the email's to use, so a forwarded link does not let a stranger
-- in). Taking it adds or reopens the membership with the invited role.
--
-- Removing someone sets their membership inactive; nothing is deleted.

CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  email citext NOT NULL,
  role text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz NULL,
  accepted_by uuid NULL REFERENCES users (id),
  revoked_at timestamptz NULL,
  CONSTRAINT invitations_role CHECK (role IN ('co_owner', 'editor', 'contributor', 'viewer')),
  CONSTRAINT invitations_email_shape CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254),
  CONSTRAINT invitations_hash_shape CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX invitations_tenant ON invitations (tenant_id, created_at);
SELECT lb_tenant_table('invitations');

-- The people in the caller's tenant, with their emails. Users rows are private to each
-- login, so this definer reads them, and only for a tenant the caller is an active member of.
CREATE FUNCTION lb_tenant_members()
  RETURNS TABLE (user_id uuid, email text, name text, role text, active boolean, joined_at timestamptz)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT m.user_id, u.email::text, u.name, m.role, m.active, m.created_at
  FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
  WHERE m.tenant_id = lb_tenant()
    AND EXISTS (SELECT 1 FROM user_tenant_memberships me
                WHERE me.tenant_id = lb_tenant() AND me.user_id = lb_user() AND me.active)
  ORDER BY (m.role = 'owner') DESC, m.created_at
$$;

-- What an invite link is for, so the page can say who asked and for what before the person
-- takes it. Nothing for a link that is unknown, used, withdrawn or past its date.
CREATE FUNCTION lb_invite_peek(p_hash text)
  RETURNS TABLE (tenant_name text, tenant_mode text, email text, role text, invited_by_name text, expires_at timestamptz)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT t.name, t.mode, i.email::text, i.role, coalesce(u.name, 'Someone'), i.expires_at
  FROM invitations i JOIN tenants t ON t.id = i.tenant_id JOIN users u ON u.id = i.invited_by
  WHERE i.token_hash = p_hash AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
$$;

-- Take an invite as the signed in login. Returns the tenant id, or an error code word:
-- 'gone' (unknown, used, withdrawn or expired) or 'email' (signed in with another email).
CREATE FUNCTION lb_invite_accept(p_hash text)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_inv invitations%ROWTYPE;
  v_email citext;
  v_role text;
BEGIN
  IF lb_user() IS NULL THEN
    RAISE EXCEPTION 'sign in first' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_inv FROM invitations i
    WHERE i.token_hash = p_hash AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'gone';
  END IF;
  SELECT u.email INTO v_email FROM users u WHERE u.id = lb_user();
  IF v_email IS DISTINCT FROM v_inv.email THEN
    RETURN 'email';
  END IF;
  UPDATE invitations SET accepted_at = now(), accepted_by = lb_user() WHERE id = v_inv.id;
  -- The owner stays the owner: an invite never changes the role of someone who owns it.
  SELECT m.role INTO v_role FROM user_tenant_memberships m WHERE m.user_id = lb_user() AND m.tenant_id = v_inv.tenant_id;
  IF v_role = 'owner' THEN
    RETURN v_inv.tenant_id::text;
  END IF;
  INSERT INTO user_tenant_memberships (user_id, tenant_id, role, active)
    VALUES (lb_user(), v_inv.tenant_id, v_inv.role, true)
    ON CONFLICT (user_id, tenant_id) DO UPDATE SET role = EXCLUDED.role, active = true;
  INSERT INTO audit_log (tenant_id, actor_user_id, action, target_type, target_id, after)
    VALUES (v_inv.tenant_id, lb_user(), 'member.joined', 'user', lb_user()::text, jsonb_build_object('role', v_inv.role));
  RETURN v_inv.tenant_id::text;
END
$$;

REVOKE ALL ON FUNCTION lb_tenant_members, lb_invite_peek, lb_invite_accept FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_tenant_members, lb_invite_peek, lb_invite_accept TO lb_app;
