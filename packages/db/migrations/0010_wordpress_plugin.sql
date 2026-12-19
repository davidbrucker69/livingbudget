-- 0010 WORDPRESS PLUGIN: the WordPress/WooCommerce companion plugin (spec 1.2, 3.2, 4, Phase 3).
--
-- The plugin is an API client. An owner of a household or business makes a site key in
-- Living Budget for one WordPress site; the plugin keeps that key in the site's own database
-- (never in a browser) and calls /api/v1 with it. Only the SHA-256 of a key is stored.
--
-- - plugin_sites is a tenant table (row level security).
-- - plugin_site_keys holds no tenant data and has no grant: only the definers below read it.
-- - woo_orders keeps one row per WooCommerce order per site, so an order sent twice (or sent
--   again after a refund) replaces itself and store sales never count twice.
-- - The Pro plugin is a plan ('plugin_pro', $99.00 per site per year, quantity = sites) or is
--   included with Business and Multi-Entity. The Pro site count lives in entitlements.features.

CREATE TABLE plugin_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  site_url text NOT NULL,
  -- The budget the plugin shows and, for a business budget, the books store sales go into.
  budget_id uuid NULL,
  -- The person who made the key. The plugin acts with their role; if they leave, it stops.
  created_by uuid NOT NULL REFERENCES users (id),
  -- Whether site admins may accept or decline suggestions from WordPress.
  allow_decisions boolean NOT NULL DEFAULT false,
  key_hint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NULL,
  plugin_version text NULL,
  revoked_at timestamptz NULL,
  revoked_by uuid NULL REFERENCES users (id),
  CONSTRAINT plugin_sites_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT plugin_sites_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT plugin_sites_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT plugin_sites_url CHECK (site_url ~ '^https?://[^\s/]+' AND char_length(site_url) <= 500),
  CONSTRAINT plugin_sites_key_hint CHECK (key_hint ~ '^lbk_[A-Za-z0-9_-]{4}$'),
  CONSTRAINT plugin_sites_version CHECK (plugin_version IS NULL OR plugin_version ~ '^[0-9A-Za-z.+-]{1,20}$'),
  CONSTRAINT plugin_sites_revoked CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
SELECT lb_tenant_table('plugin_sites');

CREATE TABLE plugin_site_keys (
  key_hash text PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  site_id uuid NOT NULL REFERENCES plugin_sites (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plugin_site_keys_hash_shape CHECK (key_hash ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX plugin_site_keys_site ON plugin_site_keys (site_id);
ALTER TABLE plugin_site_keys ENABLE ROW LEVEL SECURITY;

-- One row per WooCommerce order. net_sales_cents is the order's net sales: line totals after
-- discounts, less refunds, without tax or shipping (gap default, noted in core/plugin.ts).
CREATE TABLE woo_orders (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  site_id uuid NOT NULL,
  order_id bigint NOT NULL,
  order_month date NOT NULL,
  status text NOT NULL,
  net_sales_cents bigint NOT NULL,
  currency text NOT NULL,
  counted boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, site_id, order_id),
  CONSTRAINT woo_orders_site FOREIGN KEY (tenant_id, site_id) REFERENCES plugin_sites (tenant_id, id),
  CONSTRAINT woo_orders_id CHECK (order_id > 0),
  CONSTRAINT woo_orders_first_day CHECK (extract(day FROM order_month) = 1),
  CONSTRAINT woo_orders_status CHECK (status ~ '^[a-z0-9_-]{1,40}$'),
  CONSTRAINT woo_orders_money CHECK (net_sales_cents BETWEEN -100000000000 AND 100000000000),
  CONSTRAINT woo_orders_currency CHECK (currency ~ '^[A-Z]{3}$')
);
CREATE INDEX woo_orders_month ON woo_orders (tenant_id, site_id, order_month);
CREATE TRIGGER woo_orders_touch BEFORE UPDATE ON woo_orders FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('woo_orders');

-- Save a new site key. Called inside the tenant's transaction, for a site of that tenant.
CREATE FUNCTION lb_plugin_key_save(p_hash text, p_site uuid)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF lb_tenant() IS NULL OR NOT EXISTS (SELECT 1 FROM plugin_sites s WHERE s.id = p_site AND s.tenant_id = lb_tenant() AND s.revoked_at IS NULL) THEN
    RAISE EXCEPTION 'no such site' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO plugin_site_keys (key_hash, tenant_id, site_id) VALUES (p_hash, lb_tenant(), p_site);
END
$$;

-- The live site behind a key: not revoked, and its maker still an active member.
CREATE FUNCTION lb_plugin_key_find(p_hash text)
  RETURNS TABLE (site_id uuid, tenant_id uuid, user_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tenant uuid;
  v_site plugin_sites%ROWTYPE;
BEGIN
  SELECT k.tenant_id INTO v_tenant FROM plugin_site_keys k WHERE k.key_hash = p_hash;
  IF v_tenant IS NULL THEN
    RETURN;
  END IF;
  PERFORM set_config('app.tenant_id', v_tenant::text, true);
  SELECT s.* INTO v_site FROM plugin_site_keys k JOIN plugin_sites s ON s.id = k.site_id
  WHERE k.key_hash = p_hash AND s.revoked_at IS NULL;
  IF v_site.id IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = v_site.created_by AND m.tenant_id = v_tenant AND m.active) THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT v_site.id, v_tenant, v_site.created_by;
END
$$;

REVOKE ALL ON FUNCTION lb_plugin_key_save, lb_plugin_key_find FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_plugin_key_save, lb_plugin_key_find TO lb_app;

-- Billing: the Pro plugin is sold as its own plan to business accounts, one unit per site.
-- lb_billing_apply (0006) already takes any business plan for a business account.
ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan CHECK (plan IN ('personal_paid', 'business_paid', 'business_multi', 'plugin_pro'));
ALTER TABLE subscriptions ADD COLUMN plugin_sites integer NOT NULL DEFAULT 0;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plugin_sites CHECK (plugin_sites BETWEEN 0 AND 1000);

-- Record how many Pro sites a subscription pays for. Business and Multi-Entity include one
-- (spec 4.3 gap default); a plugin_pro subscription pays per site.
CREATE FUNCTION lb_billing_plugin_sites(p_tenant uuid, p_subscription text, p_sites integer)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE subscriptions SET plugin_sites = greatest(0, least(p_sites, 1000))
    WHERE tenant_id = p_tenant AND stripe_subscription_id = p_subscription;
END
$$;
REVOKE ALL ON FUNCTION lb_billing_plugin_sites FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_billing_plugin_sites TO lb_app;
