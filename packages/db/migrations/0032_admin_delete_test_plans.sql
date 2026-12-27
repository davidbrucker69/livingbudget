-- 0032 DELETE TEST SIGNUPS THAT HAVE A PLAN: a checkout test leaves an account marked paid, which
-- 0029 never let an admin delete. When the owner's email looks like a test (lb_looks_like_test)
-- it may now go, and the review page says that its plan is canceled at Stripe first. Everyone
-- else with billing history is still refused.
DROP FUNCTION lb_admin_delete_check(text, text, uuid[]);

-- What deleting these people or workspaces would do, and why some may not be deleted:
-- gone, self, billing (a paid plan, now or before, unless the owner's email looks like a test),
-- shared (other people use it), no_owner. plans counts the plans not yet canceled.
CREATE FUNCTION lb_admin_delete_check(p_admin_hash text, p_kind text, p_ids uuid[])
  RETURNS TABLE (id uuid, label text, owner_id uuid, owner_email text, workspaces bigint, banks bigint, plans bigint, blocked text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
#variable_conflict use_column
DECLARE
  v_admin uuid := lb_admin_require(p_admin_hash);
BEGIN
  IF p_kind NOT IN ('people', 'workspaces') THEN
    RAISE EXCEPTION 'unknown kind' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN QUERY
    WITH picked AS (
      SELECT x.id, CASE WHEN p_kind = 'people' THEN u.email::text ELSE t.name END AS label,
        CASE WHEN p_kind = 'people' THEN u.id ELSE (SELECT m.user_id FROM user_tenant_memberships m WHERE m.tenant_id = t.id AND m.active AND m.role = 'owner' ORDER BY m.created_at LIMIT 1) END AS owner_id
      FROM (SELECT DISTINCT unnest(p_ids) AS id) x
      LEFT JOIN users u ON p_kind = 'people' AND u.id = x.id AND u.deleted_at IS NULL
      LEFT JOIN tenants t ON p_kind = 'workspaces' AND t.id = x.id
    ), full_rows AS (
      SELECT p.*, coalesce(CASE WHEN p_kind = 'people'
          THEN (SELECT array_agg(m.tenant_id) FROM user_tenant_memberships m WHERE m.user_id = p.id AND m.active AND m.role = 'owner')
          ELSE ARRAY[p.id] END, ARRAY[]::uuid[]) AS tenants
      FROM picked p
    )
    SELECT f.id, f.label, f.owner_id, (SELECT u.email::text FROM users u WHERE u.id = f.owner_id), cardinality(f.tenants)::bigint,
      (SELECT count(*) FROM connections c WHERE c.tenant_id = ANY (f.tenants) AND c.status <> 'removed'),
      (SELECT count(*) FROM subscriptions s WHERE s.tenant_id = ANY (f.tenants) AND s.status <> 'canceled'),
      CASE
        WHEN f.label IS NULL THEN 'gone'
        WHEN p_kind = 'people' AND f.id = v_admin THEN 'self'
        WHEN NOT coalesce(lb_looks_like_test((SELECT u.email::text FROM users u WHERE u.id = f.owner_id)), false)
          AND (EXISTS (SELECT 1 FROM subscriptions s WHERE s.tenant_id = ANY (f.tenants))
            OR EXISTS (SELECT 1 FROM entitlements e WHERE e.tenant_id = ANY (f.tenants) AND e.plan <> 'free')) THEN 'billing'
        WHEN EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.tenant_id = ANY (f.tenants) AND m.active AND m.user_id IS DISTINCT FROM f.owner_id) THEN 'shared'
        WHEN f.owner_id IS NULL THEN 'no_owner'
      END
    FROM full_rows f ORDER BY f.label;
END
$$;

REVOKE ALL ON FUNCTION lb_admin_delete_check FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_delete_check TO lb_app;
