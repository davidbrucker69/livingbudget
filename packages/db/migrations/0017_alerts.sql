-- 0017 ALERTS AND EMAIL SETTINGS.
--
-- Spending alerts (spec: alerts with a category and a threshold %, a Paid notice): when a
-- spending category of an active personal budget reaches its threshold of this month's plan,
-- and again when it goes over plan, the people who decide get one email. Each (budget,
-- category, month, level) is sent at most once. The email names the category and the
-- percent, never an amount or a payee, like the other notices.
--
-- Bank alerts: when a bank link needs signing in again, they get one email; signing in again
-- clears the mark so a later break is told too.
--
-- Email settings: each person chooses, per budget, which notices they get. No row means on.
-- Every notice carries a one-click link that turns that kind off.

CREATE TABLE alert_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  enabled boolean NOT NULL DEFAULT true,
  threshold_pct integer NOT NULL DEFAULT 90,
  updated_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alert_settings_threshold CHECK (threshold_pct BETWEEN 50 AND 100)
);
SELECT lb_tenant_table('alert_settings');

-- A category's own choice: follow the budget ('default'), its own percent ('custom'), or never
-- alert ('off'). No row is the same as 'default'. (The app role cannot delete, so 'default'
-- is a value rather than a missing row.)
CREATE TABLE category_alerts (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  mode text NOT NULL,
  threshold_pct integer NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, category_id),
  CONSTRAINT category_alerts_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT category_alerts_mode CHECK (mode IN ('default', 'custom', 'off')),
  CONSTRAINT category_alerts_threshold CHECK ((mode = 'custom') = (threshold_pct IS NOT NULL) AND (threshold_pct IS NULL OR threshold_pct BETWEEN 50 AND 100))
);
SELECT lb_tenant_table('category_alerts');

CREATE TABLE alert_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  category_id uuid NOT NULL,
  month date NOT NULL,
  level integer NOT NULL,
  pct integer NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alert_events_once UNIQUE (budget_id, category_id, month, level),
  CONSTRAINT alert_events_level CHECK (level BETWEEN 50 AND 101)
);
CREATE INDEX alert_events_tenant ON alert_events (tenant_id, sent_at);
SELECT lb_tenant_table('alert_events', true);
GRANT USAGE ON SEQUENCE alert_events_id_seq TO lb_app;

CREATE TABLE notification_prefs (
  user_id uuid NOT NULL REFERENCES users (id),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  kind text NOT NULL,
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id, kind),
  CONSTRAINT notification_prefs_kind CHECK (kind IN ('checkup_ready', 'spending_alerts', 'bank_alerts'))
);
ALTER TABLE notification_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_prefs FORCE ROW LEVEL SECURITY;
-- A person reads and sets only their own choices, inside a budget they are in.
CREATE POLICY notification_prefs_self ON notification_prefs
  USING (user_id = lb_user() AND tenant_id = lb_tenant())
  WITH CHECK (user_id = lb_user() AND tenant_id = lb_tenant());
GRANT SELECT, INSERT, UPDATE ON notification_prefs TO lb_app;

ALTER TABLE connections ADD COLUMN relink_notified_at timestamptz NULL;
CREATE FUNCTION lb_connection_relink_reset() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'needs_relink' THEN
    NEW.relink_notified_at := NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER connections_relink_reset BEFORE UPDATE OF status ON connections
  FOR EACH ROW EXECUTE FUNCTION lb_connection_relink_reset();

-- Active personal budgets, with their tenant's time zone, for the alert pass.
CREATE FUNCTION lb_alert_budgets()
  RETURNS TABLE (tenant_id uuid, budget_id uuid, timezone text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT b.tenant_id, b.id, t.timezone FROM budgets b JOIN tenants t ON t.id = b.tenant_id
  WHERE b.mode = 'personal' AND b.status = 'active'
  ORDER BY b.tenant_id, b.id
$$;

-- Bank links that need signing in again and have not been told yet.
CREATE FUNCTION lb_relink_untold()
  RETURNS TABLE (tenant_id uuid, connection_id uuid)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT c.tenant_id, c.id FROM connections c WHERE c.status = 'needs_relink' AND c.relink_notified_at IS NULL
$$;

-- Who gets a notice of one kind in the caller's tenant: owners, co-owners and editors who have
-- not turned that kind off.
CREATE FUNCTION lb_notice_recipients(p_kind text)
  RETURNS TABLE (user_id uuid, email text, name text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT u.id, u.email::text, u.name FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
  WHERE m.tenant_id = lb_tenant() AND m.active AND m.role IN ('owner', 'co_owner', 'editor')
    AND u.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM notification_prefs p
                    WHERE p.user_id = m.user_id AND p.tenant_id = m.tenant_id AND p.kind = p_kind AND NOT p.enabled)
  ORDER BY u.email
$$;

-- One-click unsubscribe from an email link. The app checks the link's signature first.
CREATE FUNCTION lb_notice_unsubscribe(p_user uuid, p_tenant uuid, p_kind text)
  RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text;
BEGIN
  SELECT t.name INTO v_name FROM tenants t WHERE t.id = p_tenant;
  IF v_name IS NULL OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user) THEN
    RETURN NULL;
  END IF;
  INSERT INTO notification_prefs (user_id, tenant_id, kind, enabled) VALUES (p_user, p_tenant, p_kind, false)
    ON CONFLICT (user_id, tenant_id, kind) DO UPDATE SET enabled = false, updated_at = now();
  RETURN v_name;
END
$$;

REVOKE ALL ON FUNCTION lb_alert_budgets, lb_relink_untold, lb_notice_recipients, lb_notice_unsubscribe FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_alert_budgets, lb_relink_untold, lb_notice_recipients, lb_notice_unsubscribe TO lb_app;
