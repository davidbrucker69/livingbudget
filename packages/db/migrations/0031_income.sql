-- 0031 INCOME DIALS: what the business earns, for the admin Overview (Dave, 12/26/2026).
--
-- Four dials: monthly income, money collected this month, free trials that became paying, and
-- signups. The numbers come from Stripe's own list of money movements, read by the scheduler
-- (about every 15 minutes), plus the subscriptions the webhook already keeps.
--
-- Someone counts as paying only after a charge went through, never during a free trial.
-- Yearly amounts are kept whole: monthly income is the yearly total divided by twelve, rounded
-- once when shown. These tables hold Living Budget's own income, never a customer's budget
-- figures. They name no workspace, so closing one keeps the income history.
--
-- 0030 belongs to the campaign emails work; the two do not depend on each other.

-- Money in and out at Stripe: one row per balance transaction. Amounts are signed, before
-- fees; fee_cents is what Stripe kept on that row. Disputes count with refunds.
CREATE TABLE income_payments (
  stripe_id text PRIMARY KEY,
  kind text NOT NULL,
  plan text NULL,
  amount_cents bigint NOT NULL,
  fee_cents bigint NOT NULL,
  at timestamptz NOT NULL,
  CONSTRAINT income_payments_kind CHECK (kind IN ('charge', 'refund', 'fee')),
  CONSTRAINT income_payments_id CHECK (char_length(stripe_id) <= 255)
);
CREATE INDEX income_payments_at ON income_payments (at);

-- The first charge that went through for a subscription.
CREATE TABLE income_first_payments (
  stripe_subscription_id text PRIMARY KEY,
  at timestamptz NOT NULL
);

-- Who is paying now, and every start, plan change and stop. The changes add up to the total,
-- so the total at any past date is the sum of the changes before it.
CREATE TABLE income_paying (
  stripe_subscription_id text PRIMARY KEY,
  plan text NOT NULL,
  billing_interval text NOT NULL,
  base_annual_cents bigint NOT NULL,
  extra_annual_cents bigint NOT NULL,
  extra_quantity integer NOT NULL
);
CREATE TABLE income_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  stripe_subscription_id text NOT NULL,
  kind text NOT NULL,
  delta_annual_cents bigint NOT NULL,
  at timestamptz NOT NULL,
  CONSTRAINT income_changes_kind CHECK (kind IN ('started', 'changed', 'stopped'))
);
CREATE INDEX income_changes_at ON income_changes (at);

-- Free trials and how each one ended.
CREATE TABLE income_trials (
  stripe_subscription_id text PRIMARY KEY,
  ends_at timestamptz NULL,
  outcome text NULL,
  outcome_at timestamptz NULL,
  CONSTRAINT income_trials_outcome CHECK (outcome IN ('stayed', 'left')),
  CONSTRAINT income_trials_done CHECK ((outcome IS NULL) = (outcome_at IS NULL))
);

-- When the numbers were last read from Stripe, and the last error since then.
CREATE TABLE income_sync (
  one boolean PRIMARY KEY DEFAULT true CHECK (one),
  last_ok_at timestamptz NULL,
  last_error text NULL,
  CONSTRAINT income_sync_error_length CHECK (last_error IS NULL OR char_length(last_error) <= 200)
);
INSERT INTO income_sync DEFAULT VALUES;

-- The goals the admin sets. No row means no goal.
CREATE TABLE admin_goals (
  key text PRIMARY KEY,
  value bigint NOT NULL,
  updated_by uuid NOT NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_goals_key CHECK (key IN ('monthly_income', 'signups')),
  CONSTRAINT admin_goals_value CHECK (value BETWEEN 1 AND 100000000000)
);

-- No grants and no policies: only the definers below touch these tables.
ALTER TABLE income_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_first_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_paying ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_trials ENABLE ROW LEVEL SECURITY;
ALTER TABLE income_sync ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE income_payments, income_first_payments, income_paying, income_changes, income_trials, income_sync, admin_goals FROM PUBLIC;

-- Save one money movement. Safe to repeat. A charge also marks the customer's subscription as
-- paid for, unless it is still on its free trial (then the charge was for an older one).
CREATE FUNCTION lb_income_payment_record(p_id text, p_kind text, p_amount bigint, p_fee bigint, p_at timestamptz, p_customer text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sub text;
  v_plan text;
BEGIN
  IF p_kind = 'charge' AND p_customer IS NOT NULL THEN
    SELECT s.stripe_subscription_id, s.plan INTO v_sub, v_plan
      FROM billing_customers bc JOIN subscriptions s ON s.tenant_id = bc.tenant_id
      WHERE bc.stripe_customer_id = p_customer AND s.stripe_status <> 'trialing';
  END IF;
  INSERT INTO income_payments (stripe_id, kind, plan, amount_cents, fee_cents, at) VALUES (p_id, p_kind, v_plan, p_amount, p_fee, p_at)
    ON CONFLICT (stripe_id) DO UPDATE SET plan = coalesce(income_payments.plan, EXCLUDED.plan);
  IF v_sub IS NOT NULL AND p_amount > 0 THEN
    INSERT INTO income_first_payments (stripe_subscription_id, at) VALUES (v_sub, p_at) ON CONFLICT DO NOTHING;
  END IF;
END
$$;

-- Bring trials, who is paying, and the change list up to date with the subscriptions. p_prices
-- maps "plan:interval" and "extra:interval" to the price for a whole year, in cents.
CREATE FUNCTION lb_income_apply(p_prices jsonb, p_now timestamptz)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('lb_income', 0));

  INSERT INTO income_trials (stripe_subscription_id, ends_at)
    SELECT s.stripe_subscription_id, s.current_period_end FROM subscriptions s WHERE s.stripe_status = 'trialing'
    ON CONFLICT (stripe_subscription_id) DO UPDATE SET ends_at = EXCLUDED.ends_at;
  UPDATE income_trials t SET outcome = 'stayed', outcome_at = f.at
    FROM income_first_payments f WHERE f.stripe_subscription_id = t.stripe_subscription_id AND t.outcome IS NULL;
  -- Ended without a charge. A failed first charge stays open while Stripe is still trying.
  UPDATE income_trials t SET outcome = 'left', outcome_at = p_now
    WHERE t.outcome IS NULL AND NOT EXISTS (
      SELECT 1 FROM subscriptions s WHERE s.stripe_subscription_id = t.stripe_subscription_id
        AND s.status IN ('active', 'past_due') AND s.stripe_status <> 'unpaid');

  CREATE TEMP TABLE income_now ON COMMIT DROP AS
    SELECT s.stripe_subscription_id AS sub, s.plan, s.billing_interval AS every, f.at AS first_at, s.extra_quantity AS extra_qty,
      (p_prices ->> (s.plan || ':' || s.billing_interval))::bigint * CASE WHEN s.plan = 'plugin_pro' THEN greatest(s.plugin_sites, 1) ELSE 1 END AS base,
      s.extra_quantity * (p_prices ->> ('extra:' || s.billing_interval))::bigint AS extra
    FROM subscriptions s JOIN income_first_payments f USING (stripe_subscription_id)
    WHERE s.status IN ('active', 'past_due') AND s.stripe_status NOT IN ('trialing', 'unpaid');

  -- A first start is dated by the charge itself; a later restart by when it was seen.
  INSERT INTO income_changes (stripe_subscription_id, kind, delta_annual_cents, at)
    SELECT n.sub, 'started', n.base + n.extra,
        CASE WHEN EXISTS (SELECT 1 FROM income_changes c WHERE c.stripe_subscription_id = n.sub) THEN p_now ELSE n.first_at END
      FROM income_now n WHERE NOT EXISTS (SELECT 1 FROM income_paying p WHERE p.stripe_subscription_id = n.sub)
    UNION ALL
    SELECT n.sub, 'changed', n.base + n.extra - p.base_annual_cents - p.extra_annual_cents, p_now
      FROM income_now n JOIN income_paying p ON p.stripe_subscription_id = n.sub
      WHERE n.base + n.extra <> p.base_annual_cents + p.extra_annual_cents
    UNION ALL
    SELECT p.stripe_subscription_id, 'stopped', -(p.base_annual_cents + p.extra_annual_cents), p_now
      FROM income_paying p WHERE NOT EXISTS (SELECT 1 FROM income_now n WHERE n.sub = p.stripe_subscription_id);

  DELETE FROM income_paying p WHERE NOT EXISTS (SELECT 1 FROM income_now n WHERE n.sub = p.stripe_subscription_id);
  INSERT INTO income_paying (stripe_subscription_id, plan, billing_interval, base_annual_cents, extra_annual_cents, extra_quantity)
    SELECT n.sub, n.plan, n.every, n.base, n.extra, n.extra_qty FROM income_now n
    ON CONFLICT (stripe_subscription_id) DO UPDATE SET plan = EXCLUDED.plan, billing_interval = EXCLUDED.billing_interval,
      base_annual_cents = EXCLUDED.base_annual_cents, extra_annual_cents = EXCLUDED.extra_annual_cents, extra_quantity = EXCLUDED.extra_quantity;
  DROP TABLE income_now;
END
$$;

-- When the last good read was, for the scheduler to start from.
CREATE FUNCTION lb_income_last_ok()
  RETURNS timestamptz
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT last_ok_at FROM income_sync
$$;

CREATE FUNCTION lb_income_sync_note(p_at timestamptz, p_error text)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE income_sync SET last_ok_at = CASE WHEN p_error IS NULL THEN p_at ELSE last_ok_at END, last_error = left(p_error, 200)
$$;

-- Set or clear (null) one goal, and audit it.
CREATE FUNCTION lb_admin_goal_set(p_admin_hash text, p_key text, p_value bigint)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin uuid := lb_admin_require(p_admin_hash);
BEGIN
  IF p_value IS NULL THEN
    DELETE FROM admin_goals WHERE key = p_key;
  ELSE
    INSERT INTO admin_goals (key, value, updated_by) VALUES (p_key, p_value, v_admin)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now();
  END IF;
  INSERT INTO admin_audit_log (admin_user_id, action, target_type, target_id, detail)
    VALUES (v_admin, 'admin.goal_set', 'goal', p_key, jsonb_build_object('value', coalesce(p_value, 0)));
END
$$;

-- Everything behind the four dials, as one JSON object. Months and days are Central Time.
CREATE FUNCTION lb_admin_income(p_admin_hash text, p_now timestamptz)
  RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  tz constant text := 'America/Chicago';
  v_month timestamp := date_trunc('month', p_now AT TIME ZONE tz);
  v_from timestamptz := v_month AT TIME ZONE tz;
  v_to timestamptz := (v_month + interval '1 month') AT TIME ZONE tz;
  v_today date := (p_now AT TIME ZONE tz)::date;
  r jsonb;
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  SELECT jsonb_build_object(
    'sync', (SELECT jsonb_build_object('ok', last_ok_at, 'error', last_error) FROM income_sync),
    'goals', (SELECT coalesce(jsonb_object_agg(key, value), '{}') FROM admin_goals),
    'paying', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT plan, billing_interval AS every, count(*) AS n, sum(base_annual_cents) AS base, sum(extra_annual_cents) AS extra, sum(extra_quantity) AS extra_qty
      FROM income_paying GROUP BY 1, 2) x),
    'months', (SELECT jsonb_agg(x ORDER BY x.month) FROM (
      SELECT to_char(m, 'YYYY-MM') AS month,
        (SELECT coalesce(sum(c.delta_annual_cents), 0) FROM income_changes c WHERE c.at < (m + interval '1 month') AT TIME ZONE tz) AS annual
      FROM generate_series(v_month - interval '5 months', v_month, interval '1 month') m) x),
    'changes', (SELECT coalesce(jsonb_object_agg(kind, jsonb_build_object('n', n, 'annual', annual)), '{}') FROM (
      SELECT kind, count(*) AS n, sum(delta_annual_cents) AS annual FROM income_changes WHERE at >= v_from AND at < v_to GROUP BY kind) x),
    'charges', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT plan, count(*) AS n, sum(amount_cents) AS cents FROM income_payments
      WHERE kind = 'charge' AND at >= v_from AND at < v_to GROUP BY plan) x),
    'refunds', (SELECT jsonb_build_object('n', count(*), 'cents', coalesce(sum(amount_cents), 0)) FROM income_payments
      WHERE kind = 'refund' AND at >= v_from AND at < v_to),
    -- A fee on its own row is already negative; a fee kept from a charge is a plus number to take off.
    'fees', (SELECT coalesce(sum(CASE WHEN kind = 'fee' THEN amount_cents ELSE 0 END - fee_cents), 0) FROM income_payments
      WHERE at >= v_from AND at < v_to),
    -- Renewals, and first charges after a trial, still to come this month.
    'due', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT plan, billing_interval AS every, count(*) AS n, sum(extra_quantity) AS extra_qty, sum(greatest(plugin_sites, 1)) AS sites
      FROM subscriptions WHERE status = 'active' AND NOT cancel_at_period_end AND current_period_end > p_now AND current_period_end < v_to
      GROUP BY 1, 2) x),
    'failed', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT s.plan, s.billing_interval AS every, s.extra_quantity AS extra_qty, greatest(s.plugin_sites, 1) AS sites,
        o.id AS user_id, o.email::text AS email, bc.stripe_customer_id AS customer
      FROM subscriptions s LEFT JOIN billing_customers bc ON bc.tenant_id = s.tenant_id
      LEFT JOIN LATERAL (SELECT u.id, u.email FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = s.tenant_id AND m.active AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) o ON true
      WHERE s.status = 'past_due' ORDER BY s.updated_at DESC) x),
    'trial_ends', (SELECT jsonb_build_object('stayed', count(*) FILTER (WHERE outcome = 'stayed'), 'left', count(*) FILTER (WHERE outcome = 'left'))
      FROM income_trials WHERE outcome_at > p_now - interval '30 days' AND outcome_at <= p_now),
    'on_trial', (SELECT coalesce(jsonb_agg(x), '[]') FROM (
      SELECT plan, billing_interval AS every, count(*) AS n, count(*) FILTER (WHERE cancel_at_period_end) AS canceling,
        sum(extra_quantity) AS extra_qty, sum(greatest(plugin_sites, 1)) AS sites
      FROM subscriptions WHERE stripe_status = 'trialing' GROUP BY 1, 2) x),
    'ending', (SELECT coalesce(jsonb_agg(x ORDER BY x.ends), '[]') FROM (
      SELECT s.plan, s.current_period_end AS ends, s.cancel_at_period_end AS canceling, o.id AS user_id, o.email::text AS email
      FROM subscriptions s
      LEFT JOIN LATERAL (SELECT u.id, u.email FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = s.tenant_id AND m.active AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) o ON true
      WHERE s.stripe_status = 'trialing' AND s.current_period_end > p_now AND s.current_period_end <= p_now + interval '7 days'
      ORDER BY s.current_period_end LIMIT 10) x),
    -- People in the last eight weeks, by day, with how far each got. Deleted logins are left
    -- out, and so are rows made only for an admin's code (no password and no workspace).
    'signups', (WITH p AS (
        SELECT u.id, u.email::text AS email, u.created_at, (u.created_at AT TIME ZONE tz)::date AS day, u.email_confirmed_at IS NOT NULL AS confirmed,
          coalesce(w.business, false) AS business, coalesce(w.personal, false) AS personal, coalesce(w.made, false) AS made,
          coalesce(w.trial, false) AS trial, coalesce(w.on_trial, false) AS on_trial
        FROM users u
        LEFT JOIN LATERAL (SELECT bool_or(t.mode = 'business') AS business, bool_or(t.mode = 'personal') AS personal,
            bool_or(EXISTS (SELECT 1 FROM budgets b WHERE b.tenant_id = t.id AND b.activated_at IS NOT NULL)) AS made,
            bool_or(s.tenant_id IS NOT NULL) AS trial, bool_or(s.stripe_status = 'trialing') AS on_trial
          FROM user_tenant_memberships m JOIN tenants t ON t.id = m.tenant_id LEFT JOIN subscriptions s ON s.tenant_id = t.id
          WHERE m.user_id = u.id AND m.active AND m.role = 'owner') w ON true
        WHERE u.deleted_at IS NULL AND (u.created_at AT TIME ZONE tz)::date > v_today - 56 AND u.created_at <= p_now
          AND (u.password_hash IS NOT NULL OR EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.user_id = u.id))
      ), recent AS (SELECT * FROM p WHERE day > v_today - 28)
      SELECT jsonb_build_object(
        'weeks', (SELECT jsonb_agg(jsonb_build_object('from', to_char(d, 'YYYY-MM-DD'), 'n', (SELECT count(*) FROM p WHERE p.day >= d::date AND p.day < d::date + 7)) ORDER BY d)
          FROM generate_series((v_today - 55)::timestamp, (v_today - 6)::timestamp, interval '7 days') d),
        'total', (SELECT count(*) FROM recent),
        'confirmed', (SELECT count(*) FROM recent WHERE confirmed),
        'made', (SELECT count(*) FROM recent WHERE made),
        'trial', (SELECT count(*) FROM recent WHERE trial),
        'kinds', (SELECT coalesce(jsonb_object_agg(kind, jsonb_build_object('n', n, 'on_trial', t)), '{}') FROM (
          SELECT CASE WHEN business THEN 'business' WHEN personal THEN 'personal' ELSE 'none' END AS kind, count(*) AS n, count(*) FILTER (WHERE on_trial) AS t
          FROM recent GROUP BY 1) k),
        'newest', (SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', id, 'email', email, 'at', created_at) ORDER BY created_at DESC), '[]')
          FROM (SELECT * FROM recent ORDER BY created_at DESC LIMIT 3) z)))
  ) INTO r;
  RETURN r;
END
$$;

-- As in 0029, except that Paid leaves out people still on the free trial, who get a filter of
-- their own.
CREATE OR REPLACE FUNCTION lb_admin_workspaces(p_admin_hash text, p_search text, p_show text, p_sort text, p_desc boolean, p_limit integer, p_offset integer)
  RETURNS TABLE (id uuid, name text, mode text, created_at timestamptz, owner_email text,
    plan text, plan_status text, billing_interval text, stripe_status text, current_period_end timestamptz,
    cancel_at_period_end boolean, stripe_customer_id text, members bigint, bank text,
    last_checkup_at timestamptz, last_checkup_kind text, last_checkup_state text, archived boolean, total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
#variable_conflict use_column
DECLARE
  v_q text := lower(btrim(coalesce(p_search, '')));
  v_sort text := CASE p_sort WHEN 'name' THEN 'lower(name)' WHEN 'owner' THEN 'owner_email' WHEN 'last_checkup' THEN 'last_checkup_at' WHEN 'members' THEN 'members' ELSE 'created_at' END;
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY EXECUTE format($q$
    WITH w AS (
      SELECT t.id, t.name, t.mode, t.created_at,
        (SELECT u.email::text FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
          WHERE m.tenant_id = t.id AND m.active AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) AS owner_email,
        coalesce(e.plan, 'free') AS plan, coalesce(e.status, 'active') AS plan_status, e.billing_interval, s.stripe_status, s.current_period_end,
        coalesce(s.cancel_at_period_end, false) AS cancel_at_period_end, bc.stripe_customer_id,
        (SELECT count(*) FROM user_tenant_memberships m WHERE m.tenant_id = t.id AND m.active) AS members,
        CASE
          WHEN EXISTS (SELECT 1 FROM connections c WHERE c.tenant_id = t.id AND c.status = 'needs_relink') THEN 'needs_relink'
          WHEN EXISTS (SELECT 1 FROM connections c WHERE c.tenant_id = t.id AND c.status = 'active') THEN 'yes'
          ELSE 'no'
        END AS bank,
        r.run_at AS last_checkup_at, r.kind AS last_checkup_kind, r.model_state AS last_checkup_state,
        coalesce(e.plan, 'free') = 'free' AND EXISTS (SELECT 1 FROM admin_archives a WHERE a.tenant_id = t.id) AS archived
      FROM tenants t
      LEFT JOIN entitlements e ON e.tenant_id = t.id
      LEFT JOIN subscriptions s ON s.tenant_id = t.id
      LEFT JOIN billing_customers bc ON bc.tenant_id = t.id
      LEFT JOIN LATERAL (SELECT rv.run_at, rv.kind, rv.model_state FROM reviews rv WHERE rv.tenant_id = t.id ORDER BY rv.run_at DESC LIMIT 1) r ON true
      WHERE $1 = '' OR strpos(lower(t.name), $1) > 0 OR EXISTS (
        SELECT 1 FROM user_tenant_memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = t.id AND m.active AND strpos(lower(u.email::text), $1) > 0)
    )
    SELECT w.*, count(*) OVER () FROM w
    WHERE CASE $2
      WHEN 'archived' THEN archived
      WHEN 'paid' THEN plan <> 'free' AND stripe_status IS DISTINCT FROM 'trialing'
      WHEN 'trial' THEN plan <> 'free' AND stripe_status = 'trialing'
      WHEN 'past_due' THEN plan_status = 'past_due'
      WHEN 'free' THEN NOT archived AND plan = 'free'
      WHEN 'test' THEN NOT archived AND (lb_looks_like_test(owner_email) OR name ~* '\m(test|demo|e2e)\M')
      WHEN 'unused' THEN NOT archived AND last_checkup_at IS NULL AND created_at < now() - interval '30 days'
      ELSE NOT archived OR $1 <> '' END
    ORDER BY %s %s NULLS LAST, id LIMIT $3 OFFSET $4$q$, v_sort, CASE WHEN p_desc THEN 'DESC' ELSE 'ASC' END)
    USING v_q, coalesce(p_show, ''), least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
END
$$;

REVOKE ALL ON FUNCTION lb_income_payment_record, lb_income_apply, lb_income_last_ok, lb_income_sync_note, lb_admin_goal_set, lb_admin_income FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_income_payment_record, lb_income_apply, lb_income_last_ok, lb_income_sync_note, lb_admin_goal_set, lb_admin_income TO lb_app;
