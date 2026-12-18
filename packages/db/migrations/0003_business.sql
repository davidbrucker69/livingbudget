-- 0003 BUSINESS BUDGETS: ported from the Werks company budget migrations (0086, 0087, 0174)
-- and cut to what the standalone app needs. Werks "businesses" are legal_entities here, Werks
-- "people" are logins (users), and the budget row itself is the shared budgets table of 0002
-- with the wizard inputs in business_budget_inputs. Column names and checks otherwise follow
-- Werks so the lifted engine's row shapes (packages/engine/src/business/rows.ts) map 1:1.

CREATE TABLE legal_entities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  parent_id uuid NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT legal_entities_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT legal_entities_parent FOREIGN KEY (tenant_id, parent_id) REFERENCES legal_entities (tenant_id, id),
  CONSTRAINT legal_entities_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)
);
SELECT lb_tenant_table('legal_entities');

ALTER TABLE budgets ADD CONSTRAINT budgets_entity_same_tenant
  FOREIGN KEY (tenant_id, entity_id) REFERENCES legal_entities (tenant_id, id);

CREATE TABLE labor_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  CONSTRAINT labor_roles_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT labor_roles_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60)
);
SELECT lb_tenant_table('labor_roles');

-- The wizard inputs of a business budget (Werks company_budgets 0086 + 0174). Every input
-- starts empty: nothing here is a default rate or percent.
CREATE TABLE business_budget_inputs (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  wizard_step smallint NOT NULL DEFAULT 1,
  overtime_multiplier numeric(4,2) NULL,
  burden_mode text NULL,
  burden_payroll_taxes_cents bigint NULL,
  burden_workers_comp_cents bigint NULL,
  burden_unemployment_cents bigint NULL,
  burden_benefits_cents bigint NULL,
  burden_estimate_percent numeric(5,2) NULL,
  overhead_burden_percent numeric(5,2) NULL,
  job_equipment_cents bigint NULL,
  rentals_cents bigint NULL,
  pricing_adjustment_cents bigint NULL,
  unbillable_percent numeric(5,2) NULL,
  recovery_method text NULL,
  split_materials_percent numeric(5,2) NULL,
  split_equipment_percent numeric(5,2) NULL,
  split_subs_percent numeric(5,2) NULL,
  estimate_method text NULL,
  method_markup_percent numeric(5,2) NULL,
  method_margin_percent numeric(5,2) NULL,
  target_margin_percent numeric(5,2) NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, budget_id),
  CONSTRAINT bbi_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT bbi_wizard_step CHECK (wizard_step BETWEEN 1 AND 10),
  CONSTRAINT bbi_overtime CHECK (overtime_multiplier IS NULL OR (overtime_multiplier >= 1 AND overtime_multiplier <= 5)),
  CONSTRAINT bbi_burden_mode CHECK (burden_mode IS NULL OR burden_mode IN ('calculator', 'estimate')),
  CONSTRAINT bbi_burden_costs CHECK (
    (burden_payroll_taxes_cents IS NULL OR burden_payroll_taxes_cents BETWEEN 0 AND 100000000000)
    AND (burden_workers_comp_cents IS NULL OR burden_workers_comp_cents BETWEEN 0 AND 100000000000)
    AND (burden_unemployment_cents IS NULL OR burden_unemployment_cents BETWEEN 0 AND 100000000000)
    AND (burden_benefits_cents IS NULL OR burden_benefits_cents BETWEEN 0 AND 100000000000)),
  CONSTRAINT bbi_burden_percents CHECK (
    (burden_estimate_percent IS NULL OR burden_estimate_percent BETWEEN 0 AND 200)
    AND (overhead_burden_percent IS NULL OR overhead_burden_percent BETWEEN 0 AND 200)),
  CONSTRAINT bbi_totals CHECK (
    (job_equipment_cents IS NULL OR job_equipment_cents BETWEEN 0 AND 100000000000)
    AND (rentals_cents IS NULL OR rentals_cents BETWEEN 0 AND 100000000000)
    AND (pricing_adjustment_cents IS NULL OR pricing_adjustment_cents BETWEEN 0 AND 100000000000)),
  CONSTRAINT bbi_unbillable CHECK (unbillable_percent IS NULL OR (unbillable_percent >= 0 AND unbillable_percent < 100)),
  CONSTRAINT bbi_recovery_method CHECK (recovery_method IS NULL OR recovery_method IN ('labor_hours', 'split', 'job_costs')),
  CONSTRAINT bbi_split_shares CHECK (
    (split_materials_percent IS NULL OR split_materials_percent BETWEEN 0 AND 500)
    AND (split_equipment_percent IS NULL OR split_equipment_percent BETWEEN 0 AND 500)
    AND (split_subs_percent IS NULL OR split_subs_percent BETWEEN 0 AND 500)),
  CONSTRAINT bbi_estimate_method CHECK (estimate_method IS NULL OR estimate_method IN ('percent_of_sales', 'markup_on_cost', 'target_margin')),
  CONSTRAINT bbi_method_percents CHECK (
    (method_markup_percent IS NULL OR method_markup_percent BETWEEN 0 AND 500)
    AND (method_margin_percent IS NULL OR (method_margin_percent >= 0 AND method_margin_percent < 100))),
  CONSTRAINT bbi_target_margin CHECK (target_margin_percent IS NULL OR (target_margin_percent >= 0 AND target_margin_percent < 100))
);
CREATE TRIGGER bbi_touch BEFORE UPDATE ON business_budget_inputs FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('business_budget_inputs');

CREATE TABLE budget_divisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  forecast_sales_cents bigint NULL,
  prior_sales_cents bigint NULL,
  materials_cents bigint NULL,
  subs_cents bigint NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budget_divisions_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT budget_divisions_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_divisions_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT budget_divisions_position CHECK (position >= 0),
  CONSTRAINT budget_divisions_money CHECK (
    (forecast_sales_cents IS NULL OR forecast_sales_cents BETWEEN 0 AND 100000000000)
    AND (prior_sales_cents IS NULL OR prior_sales_cents BETWEEN 0 AND 100000000000)
    AND (materials_cents IS NULL OR materials_cents BETWEEN 0 AND 100000000000)
    AND (subs_cents IS NULL OR subs_cents BETWEEN 0 AND 100000000000))
);
SELECT lb_tenant_table('budget_divisions');

CREATE TABLE budget_labor_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  role_id uuid NOT NULL,
  pay_type text NOT NULL,
  headcount integer NOT NULL DEFAULT 0,
  hours_per_person integer NOT NULL DEFAULT 0,
  overtime_hours_per_person integer NOT NULL DEFAULT 0,
  wage_cents bigint NULL,
  salary_cents bigint NULL,
  bonus_cents bigint NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budget_labor_lines_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT budget_labor_lines_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_labor_lines_role FOREIGN KEY (tenant_id, role_id) REFERENCES labor_roles (tenant_id, id),
  CONSTRAINT budget_labor_lines_pay_type CHECK (pay_type IN ('hourly', 'salary')),
  CONSTRAINT budget_labor_lines_headcount CHECK (headcount BETWEEN 0 AND 999),
  CONSTRAINT budget_labor_lines_hours CHECK (hours_per_person BETWEEN 0 AND 5000 AND overtime_hours_per_person BETWEEN 0 AND 3000),
  CONSTRAINT budget_labor_lines_pay CHECK (
    (wage_cents IS NULL OR wage_cents BETWEEN 0 AND 10000000)
    AND (salary_cents IS NULL OR salary_cents BETWEEN 0 AND 10000000000)
    AND bonus_cents BETWEEN 0 AND 10000000000)
);
SELECT lb_tenant_table('budget_labor_lines');

CREATE TABLE budget_overhead_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  kind text NOT NULL,
  name text NOT NULL,
  amount_cents bigint NOT NULL DEFAULT 0,
  owner_pay boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budget_overhead_lines_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT budget_overhead_lines_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_overhead_lines_kind CHECK (kind IN ('expense', 'wage', 'equipment')),
  CONSTRAINT budget_overhead_lines_owner_pay CHECK (NOT owner_pay OR kind = 'wage'),
  CONSTRAINT budget_overhead_lines_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  CONSTRAINT budget_overhead_lines_amount CHECK (amount_cents BETWEEN 0 AND 100000000000)
);
CREATE UNIQUE INDEX budget_overhead_lines_one_owner ON budget_overhead_lines (tenant_id, budget_id) WHERE owner_pay;
SELECT lb_tenant_table('budget_overhead_lines');

CREATE TABLE budget_equipment_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  group_line_id uuid NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'job',
  calculator text NOT NULL DEFAULT 'owned',
  quantity integer NOT NULL DEFAULT 1,
  replacement_cost_cents bigint NULL,
  resale_cents bigint NULL,
  life_years integer NULL,
  inflation_percent numeric(5,2) NULL,
  monthly_payment_cents bigint NULL,
  months_in_use integer NULL,
  custom_annual_cents bigint NULL,
  maintenance_cents bigint NULL,
  insurance_cents bigint NULL,
  license_cents bigint NULL,
  fuel_cents bigint NULL,
  billable_hours integer NULL,
  hours_per_day integer NULL,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT budget_equipment_lines_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT budget_equipment_lines_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_equipment_lines_group FOREIGN KEY (tenant_id, group_line_id) REFERENCES budget_equipment_lines (tenant_id, id),
  CONSTRAINT budget_equipment_lines_not_own_group CHECK (group_line_id IS DISTINCT FROM id),
  CONSTRAINT budget_equipment_lines_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT budget_equipment_lines_kind CHECK (kind IN ('job', 'overhead')),
  CONSTRAINT budget_equipment_lines_calculator CHECK (calculator IN ('owned', 'leased', 'group', 'custom')),
  CONSTRAINT budget_equipment_lines_quantity CHECK (quantity BETWEEN 0 AND 999),
  CONSTRAINT budget_equipment_lines_money CHECK (
    (replacement_cost_cents IS NULL OR replacement_cost_cents BETWEEN 0 AND 100000000000)
    AND (resale_cents IS NULL OR resale_cents BETWEEN 0 AND 100000000000)
    AND (monthly_payment_cents IS NULL OR monthly_payment_cents BETWEEN 0 AND 10000000000)
    AND (custom_annual_cents IS NULL OR custom_annual_cents BETWEEN 0 AND 100000000000)
    AND (maintenance_cents IS NULL OR maintenance_cents BETWEEN 0 AND 100000000000)
    AND (insurance_cents IS NULL OR insurance_cents BETWEEN 0 AND 100000000000)
    AND (license_cents IS NULL OR license_cents BETWEEN 0 AND 100000000000)
    AND (fuel_cents IS NULL OR fuel_cents BETWEEN 0 AND 100000000000)),
  CONSTRAINT budget_equipment_lines_life CHECK (life_years IS NULL OR life_years BETWEEN 1 AND 60),
  CONSTRAINT budget_equipment_lines_inflation CHECK (inflation_percent IS NULL OR inflation_percent BETWEEN 0 AND 50),
  CONSTRAINT budget_equipment_lines_months CHECK (months_in_use IS NULL OR months_in_use BETWEEN 0 AND 12),
  CONSTRAINT budget_equipment_lines_hours CHECK (
    (billable_hours IS NULL OR billable_hours BETWEEN 0 AND 8784)
    AND (hours_per_day IS NULL OR hours_per_day BETWEEN 1 AND 24))
);
SELECT lb_tenant_table('budget_equipment_lines');

-- The business's chart of accounts as read from its books (CSV/Excel P&L now, connectors later).
CREATE TABLE ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  entity_id uuid NOT NULL,
  account_number text NOT NULL DEFAULT '',
  name text NOT NULL,
  type text NOT NULL,
  subtype text NULL,
  source text NOT NULL DEFAULT 'file',
  source_ref text NULL,
  active boolean NOT NULL DEFAULT true,
  CONSTRAINT ledger_accounts_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT ledger_accounts_entity FOREIGN KEY (tenant_id, entity_id) REFERENCES legal_entities (tenant_id, id),
  CONSTRAINT ledger_accounts_type CHECK (type IN ('income', 'other_income', 'cost_of_goods_sold', 'expense', 'other_expense')),
  CONSTRAINT ledger_accounts_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)
);
CREATE UNIQUE INDEX ledger_accounts_once ON ledger_accounts (tenant_id, entity_id, account_number, lower(name));
SELECT lb_tenant_table('ledger_accounts');

-- Monthly totals per account. net_cents follows the books: debits positive, so income is
-- negative (the engine's amountOf flips it). Year end closing entries are left out on import.
CREATE TABLE ledger_monthly_totals (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  entity_id uuid NOT NULL,
  account_id uuid NOT NULL,
  month date NOT NULL,
  net_cents bigint NOT NULL,
  posting_count integer NOT NULL DEFAULT 1,
  source text NOT NULL DEFAULT 'file',
  import_batch_id uuid NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, account_id, month),
  CONSTRAINT lmt_entity FOREIGN KEY (tenant_id, entity_id) REFERENCES legal_entities (tenant_id, id),
  CONSTRAINT lmt_account FOREIGN KEY (tenant_id, account_id) REFERENCES ledger_accounts (tenant_id, id),
  CONSTRAINT lmt_batch FOREIGN KEY (tenant_id, import_batch_id) REFERENCES import_batches (tenant_id, id),
  CONSTRAINT lmt_first_day CHECK (extract(day FROM month) = 1),
  CONSTRAINT lmt_count CHECK (posting_count >= 0)
);
CREATE INDEX lmt_entity_month ON ledger_monthly_totals (tenant_id, entity_id, month);
SELECT lb_tenant_table('ledger_monthly_totals');

CREATE TABLE budget_account_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  target text NOT NULL,
  target_id uuid NULL,
  account_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  CONSTRAINT bam_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT bam_account FOREIGN KEY (tenant_id, account_id) REFERENCES ledger_accounts (tenant_id, id),
  CONSTRAINT bam_target CHECK (target IN ('sales', 'materials', 'subs', 'rentals', 'job_equipment', 'overhead_line')),
  CONSTRAINT bam_target_id CHECK ((target = 'overhead_line') = (target_id IS NOT NULL))
);
CREATE UNIQUE INDEX bam_one ON budget_account_maps (tenant_id, budget_id, target,
  coalesce(target_id, '00000000-0000-0000-0000-000000000000'::uuid), account_id);
SELECT lb_tenant_table('budget_account_maps');

CREATE TABLE budget_role_rates (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  role_id uuid NOT NULL,
  wage_cents bigint NOT NULL,
  loaded_payroll_cents bigint NOT NULL,
  loaded_billable_cents bigint NOT NULL,
  overhead_cents bigint NOT NULL,
  breakeven_cents bigint NOT NULL,
  sell_cents bigint NOT NULL,
  margin_percent numeric(5,2) NOT NULL,
  version_no integer NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, budget_id, role_id),
  CONSTRAINT brr_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT brr_role FOREIGN KEY (tenant_id, role_id) REFERENCES labor_roles (tenant_id, id),
  CONSTRAINT brr_money CHECK (wage_cents >= 0 AND loaded_payroll_cents >= 0 AND loaded_billable_cents >= 0
    AND overhead_cents >= 0 AND breakeven_cents >= 0 AND sell_cents >= 0),
  CONSTRAINT brr_margin CHECK (margin_percent >= 0 AND margin_percent < 100)
);
SELECT lb_tenant_table('budget_role_rates');
