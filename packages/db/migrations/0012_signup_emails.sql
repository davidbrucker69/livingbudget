-- 0012 SIGNUP EMAILS: the internal new signup and trial checkout alerts, and one welcome
-- email per login.
--
-- Row level security hides other logins' names and emails from the app, so the webhook reads
-- the owner's contact through a definer function for one tenant. The welcome claim makes sure
-- a login gets the welcome email once, whether it goes out at signup or when the trial starts.

-- The owner of a tenant, with the tenant's mode, ZIP or postal code, and current subscription.
CREATE FUNCTION lb_tenant_owner_contact(p_tenant uuid)
  RETURNS TABLE (user_id uuid, email text, name text, mode text, postal_code text, plan text, billing_interval text, stripe_status text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT u.id, u.email::text, u.name, t.mode, t.postal_code, s.plan, s.billing_interval, s.stripe_status
  FROM tenants t
  JOIN user_tenant_memberships m ON m.tenant_id = t.id AND m.active AND m.role = 'owner'
  JOIN users u ON u.id = m.user_id
  LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status <> 'canceled'
  WHERE t.id = p_tenant
  ORDER BY m.created_at
  LIMIT 1
$$;

-- One welcome email per login. True the first time it is claimed, false after that.
CREATE TABLE welcome_emails (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  claimed_at timestamptz NOT NULL DEFAULT now()
);
-- No grant and no policy: only the definer below touches it.
ALTER TABLE welcome_emails ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION lb_welcome_email_claim(p_user uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN
    RETURN false;
  END IF;
  INSERT INTO welcome_emails (user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END
$$;

REVOKE ALL ON FUNCTION lb_tenant_owner_contact, lb_welcome_email_claim FROM PUBLIC;
REVOKE ALL ON TABLE welcome_emails FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_tenant_owner_contact, lb_welcome_email_claim TO lb_app;
