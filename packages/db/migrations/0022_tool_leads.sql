-- 0022 TOOL LEADS: people who ask the free Budget Checkup tool to email them their report.
--
-- A public lead capture table with no tenant. The app login may only add a lead through the
-- definer below; it cannot read, change, or remove leads, so lead emails stay private and
-- there is no public way to list them.

CREATE TABLE tool_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  first_name text,
  mode text NOT NULL CHECK (mode IN ('personal', 'business')),
  tool_slug text NOT NULL DEFAULT 'budget-checkup',
  monthly_income_cents bigint,
  locked_total_cents bigint,
  planned_flexible_cents bigint,
  actual_flexible_cents bigint,
  drift_cents bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tool_leads_email_len CHECK (char_length(email) BETWEEN 3 AND 254),
  CONSTRAINT tool_leads_first_name_len CHECK (first_name IS NULL OR char_length(first_name) <= 60)
);
ALTER TABLE tool_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE tool_leads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE tool_leads FROM PUBLIC;
REVOKE ALL ON TABLE tool_leads FROM lb_app;
CREATE INDEX tool_leads_created_at ON tool_leads (created_at);

-- Save one lead and return its id. Bad emails or modes are refused.
CREATE FUNCTION lb_tool_lead_add(
  p_email text, p_first_name text, p_mode text,
  p_income bigint, p_locked bigint, p_planned bigint, p_actual bigint, p_drift bigint
) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_first_name, '')), '');
  v_id uuid;
BEGIN
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' OR char_length(v_email) > 254 THEN
    RAISE EXCEPTION 'invalid email';
  END IF;
  IF p_mode NOT IN ('personal', 'business') THEN
    RAISE EXCEPTION 'invalid mode';
  END IF;
  INSERT INTO tool_leads (email, first_name, mode, monthly_income_cents, locked_total_cents, planned_flexible_cents, actual_flexible_cents, drift_cents)
    VALUES (v_email, left(v_name, 60), p_mode, p_income, p_locked, p_planned, p_actual, p_drift)
    RETURNING id INTO v_id;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION lb_tool_lead_add(text, text, text, bigint, bigint, bigint, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_tool_lead_add(text, text, text, bigint, bigint, bigint, bigint, bigint) TO lb_app;
