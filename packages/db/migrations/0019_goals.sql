-- 0019 SAVINGS GOALS.
--
-- A goal is a target on a savings or goal category (0002): an amount, an optional date and
-- what was already saved when it started. Money put toward it is spending in its category
-- (a transfer to savings categorized to the goal) plus any amounts a person records by hand
-- (insert-only, so the history stays). An optional monthly schedule is a goal_schedule
-- commitment, so checkups see it like any other commitment.

CREATE TABLE savings_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid NOT NULL,
  name text NOT NULL,
  target_cents bigint NOT NULL,
  target_date date NULL,
  start_saved_cents bigint NOT NULL DEFAULT 0,
  started_on date NOT NULL,
  status text NOT NULL DEFAULT 'active',
  schedule_id uuid NULL,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT savings_goals_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT savings_goals_category FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id),
  CONSTRAINT savings_goals_schedule FOREIGN KEY (tenant_id, schedule_id) REFERENCES commitments (tenant_id, id),
  CONSTRAINT savings_goals_status CHECK (status IN ('active', 'reached', 'stopped')),
  CONSTRAINT savings_goals_target CHECK (target_cents BETWEEN 1 AND 100000000000),
  CONSTRAINT savings_goals_start CHECK (start_saved_cents BETWEEN 0 AND 100000000000),
  CONSTRAINT savings_goals_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)
);
-- One open goal per category.
CREATE UNIQUE INDEX savings_goals_one_open ON savings_goals (tenant_id, category_id) WHERE status <> 'stopped';
CREATE TRIGGER savings_goals_touch BEFORE UPDATE ON savings_goals FOR EACH ROW EXECUTE FUNCTION lb_touch();
SELECT lb_tenant_table('savings_goals');

CREATE TABLE goal_adjustments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  goal_id uuid NOT NULL,
  amount_cents bigint NOT NULL,
  on_date date NOT NULL,
  note text NULL,
  created_by uuid NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT goal_adjustments_goal FOREIGN KEY (tenant_id, goal_id) REFERENCES savings_goals (tenant_id, id),
  CONSTRAINT goal_adjustments_amount CHECK (amount_cents <> 0 AND amount_cents BETWEEN -100000000000 AND 100000000000),
  CONSTRAINT goal_adjustments_note_length CHECK (note IS NULL OR char_length(note) <= 200)
);
CREATE INDEX goal_adjustments_goal ON goal_adjustments (tenant_id, goal_id, on_date);
SELECT lb_tenant_table('goal_adjustments', true);
GRANT USAGE ON SEQUENCE goal_adjustments_id_seq TO lb_app;
