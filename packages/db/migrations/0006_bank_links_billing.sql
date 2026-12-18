-- 0006 BANK LINKS AND BILLING: Plaid connections and their accounts, and Stripe billing.
--
-- Bank links (spec 3.1, 4.1): a connection is one Plaid item. Its access token is sealed by
-- the server (AES-256-GCM, key from LB_SEAL_KEY) before it is stored, is read-only at Plaid,
-- and is never shown or logged. Each Plaid account is an accounts row tied to its connection.
--
-- Billing (spec 4.3): Stripe webhooks are the only writer of subscriptions and entitlements,
-- through lb_billing_apply below. The app reads entitlements and nothing else gates.

CREATE TABLE connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  provider text NOT NULL DEFAULT 'plaid',
  item_id text NOT NULL,
  sealed_token text NULL,
  institution text NULL,
  status text NOT NULL DEFAULT 'active',
  sync_cursor text NULL,
  last_sync_at timestamptz NULL,
  last_error text NULL,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT connections_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT connections_item_once UNIQUE (provider, item_id),
  CONSTRAINT connections_provider CHECK (provider IN ('plaid', 'qbo', 'xero', 'sage', 'netsuite', 'woocommerce')),
  CONSTRAINT connections_status CHECK (status IN ('active', 'needs_relink', 'removed')),
  -- A removed connection keeps no token.
  CONSTRAINT connections_removed_token CHECK (status <> 'removed' OR sealed_token IS NULL),
  CONSTRAINT connections_error_length CHECK (last_error IS NULL OR char_length(last_error) <= 200)
);
CREATE TRIGGER connections_touch BEFORE UPDATE ON connections FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('connections');

ALTER TABLE accounts ADD COLUMN provider_account_id text NULL;
-- Sync is paused for accounts past the plan's allowance (a downgrade keeps the data).
ALTER TABLE accounts ADD COLUMN sync_on boolean NOT NULL DEFAULT true;
ALTER TABLE accounts ADD CONSTRAINT accounts_connection FOREIGN KEY (tenant_id, connection_id) REFERENCES connections (tenant_id, id);
ALTER TABLE accounts ADD CONSTRAINT accounts_provider_link CHECK ((connection_id IS NULL) = (provider_account_id IS NULL));
CREATE UNIQUE INDEX accounts_provider_once ON accounts (tenant_id, connection_id, provider_account_id) WHERE provider_account_id IS NOT NULL;

-- Plaid webhooks name an item, not a tenant: this finds the connection for one item id.
CREATE FUNCTION lb_connection_for_item(p_provider text, p_item text)
  RETURNS TABLE (tenant_id uuid, connection_id uuid)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT c.tenant_id, c.id FROM connections c WHERE c.provider = p_provider AND c.item_id = p_item AND c.status <> 'removed'
$$;

-- The scheduled sync finds every live connection, ids only; each sync runs inside its tenant.
CREATE FUNCTION lb_live_connections()
  RETURNS TABLE (tenant_id uuid, connection_id uuid)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT c.tenant_id, c.id FROM connections c WHERE c.status = 'active' ORDER BY c.last_sync_at NULLS FIRST
$$;

-- Plaid can take back a posted transaction. The app role has no DELETE, so this removes only
-- bank-synced rows of the current tenant, by their Plaid ids.
CREATE FUNCTION lb_remove_synced_transactions(p_account uuid, p_refs text[])
  RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  IF lb_tenant() IS NULL THEN
    RAISE EXCEPTION 'no tenant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM transactions t
    WHERE t.tenant_id = lb_tenant() AND t.account_id = p_account AND t.source = 'plaid' AND t.source_ref = ANY (p_refs);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;

REVOKE ALL ON FUNCTION lb_connection_for_item, lb_live_connections, lb_remove_synced_transactions FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_connection_for_item, lb_live_connections, lb_remove_synced_transactions TO lb_app;

-- Billing. One Stripe customer per tenant, made at first checkout.
CREATE TABLE billing_customers (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  stripe_customer_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_customers_shape CHECK (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$')
);
-- Not FORCEd: the definers below read it across tenants as the owner; the app role stays under the policy.
ALTER TABLE billing_customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_customers USING (tenant_id = lb_tenant()) WITH CHECK (tenant_id = lb_tenant());
GRANT SELECT, INSERT ON billing_customers TO lb_app;

CREATE TABLE subscriptions (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  stripe_subscription_id text NOT NULL UNIQUE,
  plan text NOT NULL,
  billing_interval text NOT NULL,
  status text NOT NULL,
  stripe_status text NOT NULL,
  current_period_end timestamptz NULL,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  extra_item_id text NULL,
  extra_quantity integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT subscriptions_plan CHECK (plan IN ('personal_paid', 'business_paid', 'business_multi')),
  CONSTRAINT subscriptions_interval CHECK (billing_interval IN ('month', 'year')),
  CONSTRAINT subscriptions_status CHECK (status IN ('active', 'past_due', 'canceled', 'paused')),
  CONSTRAINT subscriptions_extra CHECK (extra_quantity >= 0)
);
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscriptions USING (tenant_id = lb_tenant());
GRANT SELECT ON subscriptions TO lb_app;

-- Each Stripe event is applied once.
CREATE TABLE billing_events (
  stripe_event_id text PRIMARY KEY,
  kind text NOT NULL,
  tenant_id uuid NULL REFERENCES tenants (id),
  received_at timestamptz NOT NULL DEFAULT now()
);
-- No grant and no policy: only the claim function below touches it.
ALTER TABLE billing_events ENABLE ROW LEVEL SECURITY;

-- Claim an event id. False when it was already applied.
CREATE FUNCTION lb_billing_event_claim(p_event text, p_kind text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO billing_events (stripe_event_id, kind) VALUES (p_event, p_kind) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END
$$;

-- The tenant a Stripe customer belongs to.
CREATE FUNCTION lb_billing_tenant_of(p_customer text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT tenant_id FROM billing_customers WHERE stripe_customer_id = p_customer
$$;

-- Apply a subscription as Stripe reports it: the subscription row and the entitlements.
-- The plan must match the tenant's mode (a household never gets a business plan). A paid
-- plan that ends falls back to Free, which is forever, and keeps every record.
CREATE FUNCTION lb_billing_apply(
  p_tenant uuid, p_customer text, p_subscription text, p_plan text, p_interval text,
  p_status text, p_stripe_status text, p_period_end timestamptz, p_cancel_at_end boolean,
  p_extra_item text, p_extra_qty integer)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_mode text;
  v_owner uuid;
  v_limit integer;
BEGIN
  SELECT mode INTO v_mode FROM tenants WHERE id = p_tenant;
  IF v_mode IS NULL THEN
    RAISE EXCEPTION 'unknown tenant' USING ERRCODE = 'no_data_found';
  END IF;
  SELECT tenant_id INTO v_owner FROM billing_customers WHERE stripe_customer_id = p_customer;
  IF v_owner IS DISTINCT FROM p_tenant THEN
    RAISE EXCEPTION 'customer belongs to another tenant' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (v_mode = 'personal') <> (p_plan = 'personal_paid') THEN
    RAISE EXCEPTION 'plan does not fit the account' USING ERRCODE = 'check_violation';
  END IF;
  -- A newer subscription replaces an ended one; an event for an older, ended one changes nothing.
  IF EXISTS (SELECT 1 FROM subscriptions s WHERE s.tenant_id = p_tenant AND s.stripe_subscription_id <> p_subscription AND s.status <> 'canceled')
     AND p_status = 'canceled' THEN
    RETURN;
  END IF;
  INSERT INTO subscriptions (tenant_id, stripe_subscription_id, plan, billing_interval, status, stripe_status,
      current_period_end, cancel_at_period_end, extra_item_id, extra_quantity, updated_at)
    VALUES (p_tenant, p_subscription, p_plan, p_interval, p_status, p_stripe_status, p_period_end, p_cancel_at_end,
      p_extra_item, p_extra_qty, now())
    ON CONFLICT (tenant_id) DO UPDATE SET stripe_subscription_id = EXCLUDED.stripe_subscription_id, plan = EXCLUDED.plan,
      billing_interval = EXCLUDED.billing_interval, status = EXCLUDED.status, stripe_status = EXCLUDED.stripe_status,
      current_period_end = EXCLUDED.current_period_end, cancel_at_period_end = EXCLUDED.cancel_at_period_end,
      extra_item_id = EXCLUDED.extra_item_id, extra_quantity = EXCLUDED.extra_quantity, updated_at = now();
  -- Entitlements and the audit log keep row level security even for the owner.
  PERFORM set_config('app.tenant_id', p_tenant::text, true);
  v_limit := CASE WHEN p_plan = 'personal_paid' THEN 2 ELSE 0 END;
  UPDATE entitlements SET
      plan = CASE WHEN p_status = 'canceled' THEN 'free' ELSE p_plan END,
      billing_interval = CASE WHEN p_status = 'canceled' THEN NULL ELSE p_interval END,
      status = CASE WHEN p_status = 'canceled' THEN 'active' ELSE p_status END,
      linked_account_limit = CASE WHEN p_status = 'canceled' THEN 0 ELSE v_limit END,
      extra_linked_accounts = CASE WHEN p_status = 'canceled' THEN 0 ELSE p_extra_qty END
    WHERE tenant_id = p_tenant;
  INSERT INTO audit_log (tenant_id, actor_user_id, actor_process, action, target_type, target_id, after)
    VALUES (p_tenant, NULL, 'billing', 'entitlements.change', 'tenant', p_tenant,
      jsonb_build_object('plan', p_plan, 'interval', p_interval, 'status', p_status, 'extraAccounts', p_extra_qty));
END
$$;

REVOKE ALL ON FUNCTION lb_billing_event_claim, lb_billing_tenant_of, lb_billing_apply FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_billing_event_claim, lb_billing_tenant_of, lb_billing_apply TO lb_app;
