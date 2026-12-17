-- 0004 REVIEWS, PROPOSALS, DECLINE MEMORY AND DATED VERSIONS (both modes).
-- Ported in shape from Werks 0088 (versions) and 0276/0281 (live reviews), widened for the
-- personal engine's finding kinds and the spec's statuses.

CREATE TABLE review_settings (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  live_on boolean NOT NULL DEFAULT false,
  frequency text NOT NULL DEFAULT 'monthly',
  run_day smallint NOT NULL DEFAULT 10,
  notify boolean NOT NULL DEFAULT true,
  -- Engine parameters (windows, thresholds, floors, re-propose %, rounding). Validated by the
  -- engine's range checks on save; an empty object means the starting values.
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid NULL REFERENCES users (id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, budget_id),
  CONSTRAINT review_settings_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT review_settings_frequency CHECK (frequency IN ('weekly', 'monthly', 'quarterly')),
  CONSTRAINT review_settings_run_day CHECK (
    (frequency = 'weekly' AND run_day BETWEEN 1 AND 7) OR (frequency <> 'weekly' AND run_day BETWEEN 1 AND 28)),
  CONSTRAINT review_settings_params CHECK (jsonb_typeof(params) = 'object')
);
SELECT lb_tenant_table('review_settings');

-- A review: scheduled (with a period key, claimed once per budget per period) or a manual
-- checkup (no period key, never limited by the claim).
CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  kind text NOT NULL,
  period_key text NULL,
  run_at timestamptz NOT NULL DEFAULT now(),
  run_by uuid NULL REFERENCES users (id),
  books_through date NULL,
  model_state text NOT NULL DEFAULT 'skipped',
  summary text NULL,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  version_no integer NULL,
  proposal_count integer NOT NULL DEFAULT 0,
  suppressed_count integer NOT NULL DEFAULT 0,
  mailed_count integer NOT NULL DEFAULT 0,
  CONSTRAINT reviews_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT reviews_once UNIQUE (tenant_id, budget_id, period_key),
  CONSTRAINT reviews_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT reviews_kind CHECK (kind IN ('scheduled', 'manual')),
  CONSTRAINT reviews_period_matches_kind CHECK ((kind = 'scheduled') = (period_key IS NOT NULL)),
  CONSTRAINT reviews_period_format CHECK (period_key IS NULL OR period_key ~ '^\d{4}-(W\d{2}|\d{2}|Q[1-4])$'),
  CONSTRAINT reviews_model_state CHECK (model_state IN ('done', 'skipped', 'failed')),
  CONSTRAINT reviews_summary_length CHECK (summary IS NULL OR char_length(summary) <= 2000),
  CONSTRAINT reviews_counts CHECK (proposal_count >= 0 AND suppressed_count >= 0 AND mailed_count >= 0)
);
CREATE INDEX reviews_budget_run ON reviews (tenant_id, budget_id, run_at);
SELECT lb_tenant_table('reviews');

-- A proposal holds only engine amounts. Model text and the hold flag are separate fields.
-- An edited acceptance stores the person's amount in edited_to_cents, never over to_cents.
CREATE TABLE proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  review_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  key text NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  rule_text text NOT NULL,
  model_explanation text NULL,
  hold boolean NOT NULL DEFAULT false,
  hold_source text NULL,
  from_cents bigint NULL,
  to_cents bigint NULL,
  target_type text NOT NULL,
  target_id text NULL,
  target_detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open',
  decided_by uuid NULL REFERENCES users (id),
  decided_at timestamptz NULL,
  edited_to_cents bigint NULL,
  version_no integer NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT proposals_tenant_id_id_key UNIQUE (tenant_id, id),
  CONSTRAINT proposals_review FOREIGN KEY (tenant_id, review_id) REFERENCES reviews (tenant_id, id),
  CONSTRAINT proposals_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT proposals_key_length CHECK (char_length(key) BETWEEN 1 AND 120),
  CONSTRAINT proposals_kind CHECK (kind IN ('sales', 'line', 'new', 'cat', 'income', 'savings', 'balance', 'index', 'notice')),
  CONSTRAINT proposals_texts CHECK (char_length(title) BETWEEN 1 AND 200 AND char_length(rule_text) BETWEEN 1 AND 1200
    AND (model_explanation IS NULL OR char_length(model_explanation) <= 800)),
  CONSTRAINT proposals_hold_source CHECK (hold_source IS NULL OR hold_source IN ('model', 'rule')),
  -- Gap 15 default: only notices and a leftover shortfall carry no amounts.
  CONSTRAINT proposals_amounts CHECK (
    (from_cents IS NULL AND to_cents IS NULL AND kind IN ('notice', 'balance'))
    OR (from_cents >= 0 AND to_cents >= 0)),
  CONSTRAINT proposals_edited CHECK (edited_to_cents IS NULL OR (edited_to_cents >= 0 AND status = 'edited_accepted')),
  CONSTRAINT proposals_status CHECK (status IN ('open', 'accepted', 'edited_accepted', 'declined', 'replaced', 'suppressed')),
  CONSTRAINT proposals_decided CHECK (
    (status IN ('accepted', 'edited_accepted', 'declined')) = (decided_at IS NOT NULL AND decided_by IS NOT NULL)),
  CONSTRAINT proposals_target_detail CHECK (jsonb_typeof(target_detail) = 'object')
);
CREATE INDEX proposals_budget_status ON proposals (tenant_id, budget_id, status);
CREATE UNIQUE INDEX proposals_one_open_per_key ON proposals (tenant_id, budget_id, key) WHERE status = 'open';
SELECT lb_tenant_table('proposals');

-- Engine amounts on a proposal never change after it is stored.
CREATE FUNCTION lb_proposal_amount_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.from_cents IS DISTINCT FROM OLD.from_cents OR NEW.to_cents IS DISTINCT FROM OLD.to_cents
     OR NEW.key IS DISTINCT FROM OLD.key OR NEW.rule_text IS DISTINCT FROM OLD.rule_text THEN
    RAISE EXCEPTION 'proposal engine fields cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status <> 'open' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'proposal % is already %', OLD.id, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER proposals_amount_guard BEFORE UPDATE ON proposals
  FOR EACH ROW EXECUTE FUNCTION lb_proposal_amount_guard();

-- Each decline, kept forever; the latest per key is the one the filter reads.
CREATE TABLE decline_memory (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  key text NOT NULL,
  proposal_id uuid NOT NULL,
  declined_from_cents bigint NULL,
  declined_to_cents bigint NULL,
  declined_index_value numeric NULL,
  declined_at timestamptz NOT NULL DEFAULT now(),
  declined_by uuid NOT NULL REFERENCES users (id),
  CONSTRAINT decline_memory_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT decline_memory_proposal FOREIGN KEY (tenant_id, proposal_id) REFERENCES proposals (tenant_id, id)
);
CREATE INDEX decline_memory_latest ON decline_memory (tenant_id, budget_id, key, declined_at DESC);
SELECT lb_tenant_table('decline_memory', true);
GRANT USAGE ON SEQUENCE decline_memory_id_seq TO lb_app;
CREATE TRIGGER decline_memory_insert_only BEFORE UPDATE OR DELETE ON decline_memory
  FOR EACH ROW EXECUTE FUNCTION lb_refuse_change();

-- Dated, immutable budget versions. A version is written only when a figure moved (the
-- content hash differs from the previous version's). Budget vs actual for a month uses the
-- version in force that month.
CREATE TABLE budget_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  budget_id uuid NOT NULL,
  version_no integer NOT NULL,
  effective_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid NULL REFERENCES users (id),
  actor_process text NULL,
  reason text NOT NULL,
  proposal_id uuid NULL,
  figures jsonb NOT NULL,
  content_hash text NOT NULL,
  CONSTRAINT budget_versions_one_no UNIQUE (tenant_id, budget_id, version_no),
  CONSTRAINT budget_versions_budget FOREIGN KEY (tenant_id, budget_id) REFERENCES budgets (tenant_id, id),
  CONSTRAINT budget_versions_proposal FOREIGN KEY (tenant_id, proposal_id) REFERENCES proposals (tenant_id, id),
  CONSTRAINT budget_versions_no CHECK (version_no >= 1),
  CONSTRAINT budget_versions_actor CHECK (actor_user_id IS NOT NULL OR actor_process IS NOT NULL),
  CONSTRAINT budget_versions_reason CHECK (reason IN ('activation', 'manual_edit', 'accepted_proposal', 'edited_acceptance', 'index_change')),
  CONSTRAINT budget_versions_proposal_reason CHECK (
    (reason IN ('accepted_proposal', 'edited_acceptance', 'index_change')) = (proposal_id IS NOT NULL)),
  CONSTRAINT budget_versions_figures CHECK (jsonb_typeof(figures) = 'object'),
  CONSTRAINT budget_versions_hash CHECK (content_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX budget_versions_in_force ON budget_versions (tenant_id, budget_id, effective_on, version_no);
SELECT lb_tenant_table('budget_versions', true);
CREATE TRIGGER budget_versions_insert_only BEFORE UPDATE OR DELETE ON budget_versions
  FOR EACH ROW EXECUTE FUNCTION lb_refuse_change();
