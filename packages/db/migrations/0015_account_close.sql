-- 0015 CLOSE AND DELETE: an owner closes a budget, and a person deletes their login.
--
-- Spec (privacy): users can export and delete their data. Closing a budget removes every row
-- of that tenant, including its audit log, after the app has canceled its Stripe billing and
-- removed its bank links at Plaid. Deleting a login closes every budget the person owns,
-- takes them out of the ones they were invited to, and scrubs the login itself: the email,
-- name and password are cleared, so nothing about the person is kept and the email can sign
-- up again. The users row stays (with deleted_at) because other budgets' history points at
-- it; it no longer says who it was.
--
-- A short log keeps only that a tenant was closed and when, with no name or figures, so
-- support can answer "was it deleted?".

ALTER TABLE users ADD COLUMN deleted_at timestamptz NULL;

CREATE TABLE closed_tenants (
  tenant_id uuid PRIMARY KEY,
  mode text NOT NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  CONSTRAINT closed_tenants_reason CHECK (reason IN ('owner_closed', 'account_deleted'))
);
-- No grant: only the definers below write it.
ALTER TABLE closed_tenants ENABLE ROW LEVEL SECURITY;

-- Remove every row of one tenant. Only its active owner may, and only for the login that is
-- signed in. Insert-only guards are paused for this tenant's delete and back on before the
-- function returns (same transaction). Tables go in whatever order their foreign keys allow.
CREATE FUNCTION lb_tenant_purge(p_tenant uuid, p_reason text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mode text;
  v_left text[];
  v_next text[];
  v_t text;
  v_guard record;
  v_pass int := 0;
BEGIN
  IF lb_user() IS NULL OR NOT EXISTS (
    SELECT 1 FROM user_tenant_memberships m
    WHERE m.tenant_id = p_tenant AND m.user_id = lb_user() AND m.role = 'owner' AND m.active) THEN
    RAISE EXCEPTION 'only the owner can close this budget' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  SELECT t.mode INTO v_mode FROM tenants t WHERE t.id = p_tenant;

  FOR v_guard IN SELECT tg.tgrelid::regclass AS rel, tg.tgname FROM pg_trigger tg
      WHERE NOT tg.tgisinternal AND tg.tgfoid = 'lb_refuse_change'::regproc AND tg.tgrelid <> 'admin_audit_log'::regclass LOOP
    EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', v_guard.rel, v_guard.tgname);
  END LOOP;

  -- Other people's sessions that had this budget open just lose the choice.
  UPDATE sessions SET tenant_id = NULL WHERE tenant_id = p_tenant;

  SELECT array_agg(c.table_name::text) INTO v_left FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND c.table_name <> 'sessions';
  WHILE coalesce(array_length(v_left, 1), 0) > 0 LOOP
    v_pass := v_pass + 1;
    IF v_pass > 60 THEN
      RAISE EXCEPTION 'could not close the budget: % left', array_to_string(v_left, ', ');
    END IF;
    v_next := ARRAY[]::text[];
    FOREACH v_t IN ARRAY v_left LOOP
      BEGIN
        EXECUTE format('DELETE FROM %I WHERE tenant_id = $1', v_t) USING p_tenant;
      EXCEPTION WHEN foreign_key_violation THEN
        v_next := v_next || v_t;
      END;
    END LOOP;
    v_left := v_next;
  END LOOP;
  DELETE FROM tenants WHERE id = p_tenant;

  FOR v_guard IN SELECT tg.tgrelid::regclass AS rel, tg.tgname FROM pg_trigger tg
      WHERE NOT tg.tgisinternal AND tg.tgfoid = 'lb_refuse_change'::regproc AND tg.tgrelid <> 'admin_audit_log'::regclass LOOP
    EXECUTE format('ALTER TABLE %s ENABLE TRIGGER %I', v_guard.rel, v_guard.tgname);
  END LOOP;

  INSERT INTO closed_tenants (tenant_id, mode, reason) VALUES (p_tenant, coalesce(v_mode, 'personal'), p_reason)
    ON CONFLICT (tenant_id) DO NOTHING;
END
$$;

-- Scrub the signed in login after its budgets are closed or left. Returns the old email so the
-- app can send one goodbye note to it.
CREATE FUNCTION lb_user_scrub()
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
  UPDATE sessions SET ended_at = now() WHERE user_id = v_user AND ended_at IS NULL;
  UPDATE admin_sessions SET ended_at = now() WHERE user_id = v_user AND ended_at IS NULL;
  UPDATE users SET email = 'deleted-' || v_user::text || '@deleted.invalid', name = NULL, password_hash = NULL,
    email_confirmed_at = NULL, deleted_at = now()
    WHERE id = v_user;
  RETURN v_email;
END
$$;

REVOKE ALL ON FUNCTION lb_tenant_purge, lb_user_scrub FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_tenant_purge, lb_user_scrub TO lb_app;
