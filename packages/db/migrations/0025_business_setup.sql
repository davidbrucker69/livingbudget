-- 0025 BUSINESS SETUP: the guided setup for a business, on the same drafts (setup_runs), debts,
-- goals, cash and changes as a household (0023). What a business adds is when its money moves:
-- customers pay later, payroll has its own days, and overhead bills have due dates.

-- When an overhead line is paid. The plan stays the yearly amount; null frequency means it is
-- spread over the year. "flexible" marks a line the owner said could shrink.
ALTER TABLE budget_overhead_lines
  ADD COLUMN pay_frequency text NULL,
  ADD COLUMN next_on date NULL,
  ADD COLUMN flexible boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT budget_overhead_lines_pay_frequency CHECK (pay_frequency IS NULL OR pay_frequency IN ('weekly', 'biweekly', 'semimonthly', 'monthly', 'quarterly', 'yearly')),
  ADD CONSTRAINT budget_overhead_lines_not_flexible CHECK (NOT (owner_pay AND flexible));

-- One row for each business plan made with the setup. Every amount is one a person typed.
CREATE TABLE business_cash_plans (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  -- Sales in a normal year, January to December, used only for their proportions. Null: even.
  month_weights bigint[] NULL,
  customer_days smallint NOT NULL DEFAULT 0,
  vendor_days smallint NOT NULL DEFAULT 0,
  -- Owed to the business by customers, and by the business to vendors, on owed_on.
  receivable_cents bigint NOT NULL DEFAULT 0,
  payable_cents bigint NOT NULL DEFAULT 0,
  owed_on date NOT NULL,
  crew_follows_sales boolean NOT NULL DEFAULT false,
  payroll_frequency text NULL,
  payroll_next_on date NULL,
  owner_on_payroll boolean NOT NULL DEFAULT false,
  -- Set aside for the owner's or the company's own income taxes: each payment, and when.
  tax_cents bigint NOT NULL DEFAULT 0,
  tax_frequency text NULL,
  tax_next_on date NULL,
  updated_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, budget_id),
  CONSTRAINT bcp_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT bcp_weights CHECK (month_weights IS NULL OR (cardinality(month_weights) = 12 AND 0 <= ALL (month_weights) AND array_position(month_weights, NULL) IS NULL)),
  CONSTRAINT bcp_days CHECK (customer_days BETWEEN 0 AND 120 AND vendor_days BETWEEN 0 AND 120),
  CONSTRAINT bcp_money CHECK (receivable_cents BETWEEN 0 AND 100000000000 AND payable_cents BETWEEN 0 AND 100000000000 AND tax_cents BETWEEN 0 AND 100000000000),
  CONSTRAINT bcp_payroll_frequency CHECK (payroll_frequency IS NULL OR payroll_frequency IN ('weekly', 'biweekly', 'semimonthly', 'monthly')),
  CONSTRAINT bcp_tax_frequency CHECK (tax_frequency IS NULL OR tax_frequency IN ('federal', 'monthly', 'quarterly', 'yearly'))
);
CREATE TRIGGER bcp_touch BEFORE UPDATE ON business_cash_plans FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('business_cash_plans');

-- Kinds of debt a business has, next to the household ones.
ALTER TABLE debts DROP CONSTRAINT debts_kind;
ALTER TABLE debts ADD CONSTRAINT debts_kind CHECK (kind IN (
  'credit_card', 'car', 'student', 'medical', 'personal_loan', 'mortgage', 'tax', 'other',
  'business_loan', 'line_of_credit', 'equipment', 'cash_advance', 'vendor'));
