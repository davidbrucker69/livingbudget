-- 0005 SCHEDULED CHECKUPS: the scheduler finds every budget with scheduled checkups turned
-- on, across tenants, through this one definer function. It returns ids and schedule fields
-- only, never figures; each checkup then runs inside its own tenant under row level security.
-- The once-per-period claim is the reviews_once unique key of 0004.

CREATE FUNCTION lb_live_reviews_due()
  RETURNS TABLE (tenant_id uuid, budget_id uuid, mode text, frequency text, run_day smallint, timezone text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT s.tenant_id, s.budget_id, b.mode, s.frequency, s.run_day, t.timezone
  FROM review_settings s
  JOIN budgets b ON b.id = s.budget_id AND b.tenant_id = s.tenant_id
  JOIN tenants t ON t.id = s.tenant_id
  WHERE s.live_on AND b.status = 'active'
  ORDER BY s.tenant_id, s.budget_id
$$;
REVOKE ALL ON FUNCTION lb_live_reviews_due() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_live_reviews_due() TO lb_app;
