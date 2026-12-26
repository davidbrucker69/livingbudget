-- 0023 GUIDED SETUP, DEBT PAYOFF AND FORECAST.
--
-- The setup wizard keeps a person's answers as a draft (setup_runs) and writes the budget only
-- when they finish. Pay (income_sources), debts and the payoff choice (debts, debt_plans), cash
-- on hand and dated changes ahead are what the forecast reads next to the plan and the bills.
-- A debt's required payment is a bill commitment (0018), so it is locked in the plan, comes due
-- and is reminded like any bill; it is stored only there.
--
-- A person's reasons (goal_whys) and their draft answers are theirs alone: a second,
-- restrictive policy hides them from everyone else in the budget, owners included.

-- Who in the household pays a bill, in the person's own words. A label only.
ALTER TABLE commitments ADD COLUMN paid_by text NULL;
ALTER TABLE commitments ADD CONSTRAINT commitments_paid_by_length CHECK (paid_by IS NULL OR char_length(paid_by) BETWEEN 1 AND 60);

CREATE TABLE setup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NOT NULL REFERENCES users (id),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  step text NOT NULL DEFAULT 'situation',
  finished_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT setup_runs_answers CHECK (jsonb_typeof(answers) = 'object' AND pg_column_size(answers) < 100000),
  CONSTRAINT setup_runs_step CHECK (step ~ '^[a-z]{1,20}$')
);
CREATE UNIQUE INDEX setup_runs_one_open ON setup_runs (tenant_id, user_id) WHERE finished_at IS NULL;
CREATE TRIGGER setup_runs_touch BEFORE UPDATE ON setup_runs FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('setup_runs');
CREATE POLICY setup_runs_own ON setup_runs AS RESTRICTIVE USING (user_id = lb_user()) WITH CHECK (user_id = lb_user());

-- Rows of one setup are written in one transaction; the clock keeps them in the order typed.
CREATE TABLE goal_whys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL,
  goal_id uuid NULL,
  why text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT goal_whys_goal FOREIGN KEY (tenant_id, goal_id) REFERENCES savings_goals (tenant_id, id),
  CONSTRAINT goal_whys_kind CHECK (kind IN ('savings', 'debt', 'steady')),
  CONSTRAINT goal_whys_savings_goal CHECK ((kind = 'savings') = (goal_id IS NOT NULL)),
  CONSTRAINT goal_whys_length CHECK (char_length(btrim(why)) BETWEEN 1 AND 300)
);
CREATE INDEX goal_whys_user ON goal_whys (tenant_id, user_id) WHERE active;
SELECT lb_tenant_table('goal_whys');
CREATE POLICY goal_whys_own ON goal_whys AS RESTRICTIVE USING (user_id = lb_user()) WITH CHECK (user_id = lb_user());

-- Pay as it really arrives. For pay that changes, amount_cents is the lowest month, which the
-- plan uses; the usual and best months are kept to show the person.
CREATE TABLE income_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  name text NOT NULL,
  amount_cents bigint NOT NULL,
  frequency text NOT NULL DEFAULT 'monthly',
  next_on date NULL,
  varies boolean NOT NULL DEFAULT false,
  usual_cents bigint NULL,
  best_cents bigint NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT income_sources_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT income_sources_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT income_sources_frequency CHECK (frequency IN ('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly')),
  CONSTRAINT income_sources_amount CHECK (amount_cents BETWEEN 0 AND 100000000000),
  CONSTRAINT income_sources_range CHECK (
    (usual_cents IS NULL OR usual_cents BETWEEN amount_cents AND 100000000000)
    AND (best_cents IS NULL OR best_cents BETWEEN coalesce(usual_cents, amount_cents) AND 100000000000)),
  CONSTRAINT income_sources_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60)
);
CREATE TRIGGER income_sources_touch BEFORE UPDATE ON income_sources FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('income_sources');

CREATE TABLE debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  -- The required monthly payment is this bill.
  bill_id uuid NOT NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'credit_card',
  balance_cents bigint NOT NULL,
  balance_on date NOT NULL,
  start_balance_cents bigint NOT NULL,
  -- Yearly rate in thousandths of a percent: 24.99% is 24990.
  rate_milli_pct integer NOT NULL,
  past_due boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT debts_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT debts_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT debts_bill FOREIGN KEY (tenant_id, bill_id) REFERENCES commitments (tenant_id, id),
  CONSTRAINT debts_kind CHECK (kind IN ('credit_card', 'car', 'student', 'medical', 'personal_loan', 'mortgage', 'tax', 'other')),
  CONSTRAINT debts_balance CHECK (balance_cents BETWEEN 0 AND 100000000000 AND start_balance_cents BETWEEN 0 AND 100000000000),
  CONSTRAINT debts_rate CHECK (rate_milli_pct BETWEEN 0 AND 200000),
  CONSTRAINT debts_status CHECK (status IN ('active', 'paid', 'stopped')),
  CONSTRAINT debts_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60)
);
CREATE UNIQUE INDEX debts_one_open ON debts (tenant_id, category_id) WHERE status = 'active';
CREATE TRIGGER debts_touch BEFORE UPDATE ON debts FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('debts');

-- One payoff choice for the household: the order, the extra each month, and the payoff month
-- it showed when it was saved, so a later month reads as "moved", never as failed.
CREATE TABLE debt_plans (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  payoff_order text NOT NULL DEFAULT 'smallest',
  extra_cents bigint NOT NULL DEFAULT 0,
  category_id uuid NULL,
  payoff_month date NULL,
  updated_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT debt_plans_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT debt_plans_order CHECK (payoff_order IN ('smallest', 'highest_rate')),
  CONSTRAINT debt_plans_extra CHECK (extra_cents BETWEEN 0 AND 100000000000)
);
SELECT lb_tenant_table('debt_plans');

CREATE TABLE cash_on_hand (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  amount_cents bigint NOT NULL,
  on_date date NOT NULL,
  updated_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cash_on_hand_amount CHECK (amount_cents BETWEEN -100000000000 AND 100000000000)
);
SELECT lb_tenant_table('cash_on_hand');

-- A dated change ahead, for the forecast only: money in is positive, money out negative.
CREATE TABLE planned_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  amount_cents bigint NOT NULL,
  starts_on date NOT NULL,
  ends_on date NULL,
  once boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT planned_changes_amount CHECK (amount_cents <> 0 AND amount_cents BETWEEN -100000000000 AND 100000000000),
  CONSTRAINT planned_changes_dates CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT planned_changes_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60)
);
SELECT lb_tenant_table('planned_changes');

-- Deleting a login (0015) keeps nothing about the person: their reasons and draft answers go
-- too, in budgets they were only invited to.
CREATE FUNCTION lb_user_forget_setup()
  RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM goal_whys WHERE user_id = NEW.id;
  DELETE FROM setup_runs WHERE user_id = NEW.id;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION lb_user_forget_setup FROM PUBLIC;
CREATE TRIGGER users_forget_setup AFTER UPDATE OF deleted_at ON users FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION lb_user_forget_setup();
