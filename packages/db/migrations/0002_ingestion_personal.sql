-- 0002 INGESTION AND PERSONAL BUDGETS: accounts, saved column maps, import batches,
-- transactions with a per tenant fingerprint, categories and their rules, budgets (shared by
-- both modes), personal monthly plans and locked commitments.

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  source text NOT NULL DEFAULT 'manual',
  institution text NULL,
  name text NOT NULL,
  mask text NULL,
  type text NOT NULL DEFAULT 'checking',
  connection_id uuid NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounts_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT accounts_source CHECK (source IN ('manual', 'file', 'plaid', 'qbo', 'xero', 'sage', 'netsuite', 'woocommerce')),
  CONSTRAINT accounts_type CHECK (type IN ('checking', 'savings', 'credit_card', 'cash', 'loan', 'investment', 'other')),
  CONSTRAINT accounts_mask CHECK (mask IS NULL OR mask ~ '^[0-9A-Za-z]{2,4}$'),
  CONSTRAINT accounts_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);
SELECT lb_tenant_table('accounts');

-- A column map is saved per file layout, so the next file with the same layout imports in one step.
CREATE TABLE column_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  source text NOT NULL,
  layout_signature text NOT NULL,
  mapping jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT column_maps_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT column_maps_one_per_layout UNIQUE (tenant_id, layout_signature),
  CONSTRAINT column_maps_mapping CHECK (jsonb_typeof(mapping) = 'object')
);
SELECT lb_tenant_table('column_maps');

CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  account_id uuid NULL,
  kind text NOT NULL DEFAULT 'transactions',
  file_name text NULL,
  format text NULL,
  column_map_id uuid NULL,
  status text NOT NULL DEFAULT 'detected',
  rows_read integer NOT NULL DEFAULT 0,
  rows_added integer NOT NULL DEFAULT 0,
  rows_skipped integer NOT NULL DEFAULT 0,
  rows_rejected integer NOT NULL DEFAULT 0,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz NULL,
  CONSTRAINT import_batches_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT import_batches_account FOREIGN KEY (tenant_id, account_id) REFERENCES accounts (tenant_id, id),
  CONSTRAINT import_batches_map FOREIGN KEY (tenant_id, column_map_id) REFERENCES column_maps (tenant_id, id),
  CONSTRAINT import_batches_kind CHECK (kind IN ('transactions', 'ledger_totals')),
  CONSTRAINT import_batches_format CHECK (format IS NULL OR format IN ('csv', 'tsv', 'xlsx', 'xls', 'ofx', 'qfx', 'qif')),
  CONSTRAINT import_batches_status CHECK (status IN ('detected', 'confirmed', 'failed')),
  CONSTRAINT import_batches_counts CHECK (rows_read >= 0 AND rows_added >= 0 AND rows_skipped >= 0 AND rows_rejected >= 0)
);
SELECT lb_tenant_table('import_batches');

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  kind text NOT NULL,
  parent_id uuid NULL,
  flexible boolean NOT NULL DEFAULT false,
  priority smallint NOT NULL DEFAULT 10,
  monthly_bill boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT categories_parent FOREIGN KEY (tenant_id, parent_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT categories_kind CHECK (kind IN ('income', 'fixed_bill', 'variable', 'savings', 'debt_payment', 'goal')),
  CONSTRAINT categories_flexible CHECK (NOT flexible OR kind = 'variable'),
  CONSTRAINT categories_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60)
);
CREATE UNIQUE INDEX categories_name_once ON categories (tenant_id, lower(name)) WHERE active;
SELECT lb_tenant_table('categories');

-- The user's own categorization rules, tried first and in position order.
CREATE TABLE categorization_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  payee_contains text NULL,
  amount_min_cents bigint NULL,
  amount_max_cents bigint NULL,
  account_id uuid NULL,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  CONSTRAINT categorization_rules_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT categorization_rules_account FOREIGN KEY (tenant_id, account_id) REFERENCES accounts (tenant_id, id),
  CONSTRAINT categorization_rules_something CHECK (
    payee_contains IS NOT NULL OR amount_min_cents IS NOT NULL OR amount_max_cents IS NOT NULL OR account_id IS NOT NULL)
);
SELECT lb_tenant_table('categorization_rules');

CREATE TABLE transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  account_id uuid NOT NULL,
  posted_date date NOT NULL,
  amount_cents bigint NOT NULL,
  payee text NOT NULL DEFAULT '',
  normalized_payee text NOT NULL DEFAULT '',
  category_id uuid NULL,
  source text NOT NULL,
  source_ref text NULL,
  fingerprint text NOT NULL,
  transfer boolean NOT NULL DEFAULT false,
  pending boolean NOT NULL DEFAULT false,
  one_time boolean NOT NULL DEFAULT false,
  note text NULL,
  import_batch_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transactions_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT transactions_fingerprint_once UNIQUE (tenant_id, fingerprint),
  CONSTRAINT transactions_account FOREIGN KEY (tenant_id, account_id) REFERENCES accounts (tenant_id, id),
  CONSTRAINT transactions_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT transactions_batch FOREIGN KEY (tenant_id, import_batch_id) REFERENCES import_batches (tenant_id, id),
  CONSTRAINT transactions_source CHECK (source IN ('manual', 'file', 'plaid')),
  CONSTRAINT transactions_amount CHECK (amount_cents BETWEEN -100000000000 AND 100000000000),
  CONSTRAINT transactions_note_length CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX transactions_tenant_date ON transactions (tenant_id, posted_date);
CREATE INDEX transactions_category ON transactions (tenant_id, category_id, posted_date);
SELECT lb_tenant_table('transactions');

-- Budgets of both modes. A business budget belongs to one legal entity (0003) and carries
-- its wizard inputs in business_budget_inputs; a personal budget carries monthly plans.
-- One Active budget per owner (household or entity) per year.
CREATE TABLE budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  mode text NOT NULL,
  entity_id uuid NULL,
  budget_year smallint NOT NULL,
  -- Gap 11 default: the budget year starts in this month.
  fiscal_year_start_month smallint NOT NULL DEFAULT 1,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  change_indicator integer NOT NULL DEFAULT 0,
  activated_at timestamptz NULL,
  archived_at timestamptz NULL,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budgets_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT budgets_mode CHECK (mode IN ('personal', 'business')),
  CONSTRAINT budgets_entity CHECK ((mode = 'business') = (entity_id IS NOT NULL)),
  CONSTRAINT budgets_year CHECK (budget_year BETWEEN 2000 AND 2200),
  CONSTRAINT budgets_fy_start CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  CONSTRAINT budgets_status CHECK (status IN ('draft', 'active', 'archived')),
  CONSTRAINT budgets_active_dated CHECK (status <> 'active' OR activated_at IS NOT NULL),
  CONSTRAINT budgets_archived_dated CHECK (status <> 'archived' OR archived_at IS NOT NULL),
  CONSTRAINT budgets_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);
CREATE UNIQUE INDEX budgets_one_active ON budgets
  (tenant_id, coalesce(entity_id, '00000000-0000-0000-0000-000000000000'::uuid), budget_year)
  WHERE status = 'active';
CREATE TRIGGER budgets_touch BEFORE UPDATE ON budgets FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('budgets');

-- Personal monthly plan per category. A month the user edited by hand is never overwritten
-- by propagation; it is marked for review instead.
CREATE TABLE budget_months (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  month date NOT NULL,
  category_id uuid NOT NULL,
  planned_cents bigint NOT NULL DEFAULT 0,
  user_edited boolean NOT NULL DEFAULT false,
  needs_review boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, budget_id, month, category_id),
  CONSTRAINT budget_months_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_months_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT budget_months_first_day CHECK (extract(day FROM month) = 1),
  CONSTRAINT budget_months_amount CHECK (planned_cents BETWEEN 0 AND 100000000000)
);
SELECT lb_tenant_table('budget_months');

-- Locked commitments: rent, loan payments, insurance, fixed subscriptions, automatic savings,
-- debt and goal schedules. A lock constrains every change path.
CREATE TABLE commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  name text NOT NULL,
  kind text NOT NULL,
  amount_cents bigint NOT NULL,
  frequency text NOT NULL DEFAULT 'monthly',
  starts_on date NOT NULL,
  ends_on date NULL,
  locked boolean NOT NULL DEFAULT true,
  locked_by uuid NULL REFERENCES users (id),
  locked_at timestamptz NULL,
  linked_account_id uuid NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commitments_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT commitments_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT commitments_account FOREIGN KEY (tenant_id, linked_account_id) REFERENCES accounts (tenant_id, id),
  CONSTRAINT commitments_kind CHECK (kind IN ('bill', 'savings_schedule', 'debt_payoff', 'goal_schedule')),
  CONSTRAINT commitments_frequency CHECK (frequency IN ('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly')),
  CONSTRAINT commitments_amount CHECK (amount_cents BETWEEN 1 AND 100000000000),
  CONSTRAINT commitments_dates CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT commitments_lock_stamped CHECK (NOT locked OR (locked_by IS NOT NULL AND locked_at IS NOT NULL)),
  CONSTRAINT commitments_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);
CREATE TRIGGER commitments_touch BEFORE UPDATE ON commitments FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('commitments');

-- A locked commitment's amount, frequency and dates never change while it is locked. An
-- unlock is its own update (recorded in the audit log); only then may the terms change.
CREATE FUNCTION lb_commitment_lock_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked AND NEW.locked AND (
      NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
      OR NEW.frequency IS DISTINCT FROM OLD.frequency
      OR NEW.starts_on IS DISTINCT FROM OLD.starts_on
      OR NEW.ends_on IS DISTINCT FROM OLD.ends_on
      OR NEW.category_id IS DISTINCT FROM OLD.category_id) THEN
    RAISE EXCEPTION 'commitment % is locked; unlock it first', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER commitments_lock_guard BEFORE UPDATE ON commitments
  FOR EACH ROW EXECUTE FUNCTION lb_commitment_lock_guard();
