-- 0029 ADMIN CLEAN-UP: the same find, sort, archive and delete tools on every admin list.
--
-- Archive only tidies the admin lists. It changes nothing for the customer, and Restore puts
-- the row back. A search with no filter still finds archived rows. A workspace on a paid plan always stays in the lists, archived or not.
--
-- Delete is for test and unused records. It uses the same purge and scrub as a person closing
-- their own account (0015), and lb_admin_delete_check says what may not go: anything with
-- billing history, anything shared with other people, and the admin's own login.
--
-- The admin log can be searched but never archived or deleted: its insert-only guard stays.
-- As in 0013, these definers check a live admin session first and return no budget figures.

CREATE TABLE admin_archives (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NULL UNIQUE REFERENCES users (id),
  -- Named tenant_id so lb_tenant_purge removes the row with the workspace.
  tenant_id uuid NULL UNIQUE REFERENCES tenants (id),
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_archives_one CHECK (num_nonnulls(user_id, tenant_id) = 1)
);
ALTER TABLE admin_archives ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE admin_archives FROM PUBLIC;

ALTER TABLE cron_runs ADD COLUMN archived_at timestamptz NULL;
ALTER TABLE mail_failures ADD COLUMN archived_at timestamptz NULL;

ALTER TABLE closed_tenants DROP CONSTRAINT closed_tenants_reason;
ALTER TABLE closed_tenants ADD CONSTRAINT closed_tenants_reason CHECK (reason IN ('owner_closed', 'account_deleted', 'admin_deleted'));

-- Emails that look made up for testing: test, demo or e2e as a whole word before the @, or a
-- domain reserved for examples. Only a filter: nothing is ever deleted because of it.
CREATE FUNCTION lb_looks_like_test(p_email text)
  RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p_email ~* '(^|[._+-])(test|demo|e2e)[0-9]*([._+-]|@)'
    OR p_email ~* '@([^@]+\.)?(example\.(com|net|org)|test|example|invalid|localhost)$', false)
$$;

-- People, one page at a time, with the full count. Deleted logins hold nothing and are left out.
CREATE FUNCTION lb_admin_people(p_admin_hash text, p_search text, p_show text, p_sort text, p_desc boolean, p_limit integer, p_offset integer)
  RETURNS TABLE (id uuid, email text, name text, created_at timestamptz, email_confirmed_at timestamptz, last_sign_in timestamptz,
    workspaces bigint, archived boolean, total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
#variable_conflict use_column
DECLARE
  v_q text := lower(btrim(coalesce(p_search, '')));
  v_sort text := CASE p_sort WHEN 'email' THEN 'email' WHEN 'name' THEN 'lower(name)' WHEN 'last_sign_in' THEN 'last_sign_in' WHEN 'workspaces' THEN 'workspaces' ELSE 'created_at' END;
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY EXECUTE format($q$
    WITH p AS (
      SELECT u.id, u.email::text AS email, u.name, u.created_at, u.email_confirmed_at,
        (SELECT max(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_sign_in,
        (SELECT count(*) FROM user_tenant_memberships m WHERE m.user_id = u.id AND m.active) AS workspaces,
        EXISTS (SELECT 1 FROM admin_archives a WHERE a.user_id = u.id) AS archived
      FROM users u
      WHERE u.deleted_at IS NULL
        AND ($1 = '' OR strpos(lower(u.email::text), $1) > 0 OR strpos(lower(coalesce(u.name, '')), $1) > 0)
    )
    SELECT p.*, count(*) OVER () FROM p
    WHERE CASE $2
      WHEN 'archived' THEN archived
      WHEN 'test' THEN NOT archived AND lb_looks_like_test(email)
      WHEN 'unconfirmed' THEN NOT archived AND email_confirmed_at IS NULL
      WHEN 'quiet' THEN NOT archived AND coalesce(last_sign_in, created_at) < now() - interval '90 days'
      ELSE NOT archived OR $1 <> '' END
    ORDER BY %s %s NULLS LAST, id LIMIT $3 OFFSET $4$q$, v_sort, CASE WHEN p_desc THEN 'DESC' ELSE 'ASC' END)
    USING v_q, coalesce(p_show, ''), least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
END
$$;

-- Workspaces, one page at a time, with the full count. Columns as in lb_admin_tenants (0013).
CREATE FUNCTION lb_admin_workspaces(p_admin_hash text, p_search text, p_show text, p_sort text, p_desc boolean, p_limit integer, p_offset integer)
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
      WHEN 'paid' THEN plan <> 'free'
      WHEN 'past_due' THEN plan_status = 'past_due'
      WHEN 'free' THEN NOT archived AND plan = 'free'
      WHEN 'test' THEN NOT archived AND (lb_looks_like_test(owner_email) OR name ~* '\m(test|demo|e2e)\M')
      WHEN 'unused' THEN NOT archived AND last_checkup_at IS NULL AND created_at < now() - interval '30 days'
      ELSE NOT archived OR $1 <> '' END
    ORDER BY %s %s NULLS LAST, id LIMIT $3 OFFSET $4$q$, v_sort, CASE WHEN p_desc THEN 'DESC' ELSE 'ASC' END)
    USING v_q, coalesce(p_show, ''), least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
END
$$;

-- Cron runs and refused emails as one list. Ids read cron:12 or mail:34.
CREATE FUNCTION lb_admin_health_log(p_admin_hash text, p_search text, p_show text, p_desc boolean, p_limit integer, p_offset integer)
  RETURNS TABLE (id text, kind text, at timestamptz, seconds double precision, ok boolean, counts jsonb, error text, archived boolean, total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
#variable_conflict use_column
DECLARE
  v_q text := lower(btrim(coalesce(p_search, '')));
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY EXECUTE format($q$
    WITH l AS (
      SELECT 'cron:' || c.id AS id, 'cron' AS kind, c.started_at AS at, extract(epoch FROM c.finished_at - c.started_at)::double precision AS seconds,
        c.outcome = 'ok' AS ok, c.counts, c.error, c.archived_at IS NOT NULL AS archived FROM cron_runs c
      UNION ALL
      SELECT 'mail:' || f.id, 'mail', f.at, NULL, false, '{}'::jsonb, f.error, f.archived_at IS NOT NULL FROM mail_failures f
    )
    SELECT l.*, count(*) OVER () FROM l
    WHERE ($1 = '' OR strpos(lower(coalesce(error, '')), $1) > 0) AND CASE $2
      WHEN 'archived' THEN archived
      WHEN 'problems' THEN NOT archived AND NOT ok
      WHEN 'cron' THEN NOT archived AND kind = 'cron'
      WHEN 'mail' THEN NOT archived AND kind = 'mail'
      ELSE NOT archived END
    ORDER BY at %s, id LIMIT $3 OFFSET $4$q$, CASE WHEN p_desc THEN 'DESC' ELSE 'ASC' END)
    USING v_q, coalesce(p_show, ''), least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
END
$$;

-- The admin log, searchable. Reading only.
CREATE FUNCTION lb_admin_audit_list(p_admin_hash text, p_search text, p_show text, p_desc boolean, p_limit integer, p_offset integer)
  RETURNS TABLE (at timestamptz, admin_email text, action text, target_type text, target_id text, detail jsonb, total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
#variable_conflict use_column
DECLARE
  v_q text := lower(btrim(coalesce(p_search, '')));
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY EXECUTE format($q$
    SELECT a.at, u.email::text, a.action, a.target_type, a.target_id, a.detail, count(*) OVER ()
    FROM admin_audit_log a JOIN users u ON u.id = a.admin_user_id
    WHERE ($1 = '' OR strpos(lower(concat_ws(' ', u.email::text, a.action, a.target_type, a.target_id, a.detail::text)), $1) > 0)
      AND CASE $2
        WHEN 'actions' THEN a.action <> 'admin.view' AND a.action NOT LIKE 'admin.sign%%'
        WHEN 'sign_ins' THEN a.action LIKE 'admin.sign%%'
        WHEN 'views' THEN a.action = 'admin.view'
        ELSE true END
    ORDER BY a.at %1$s, a.id %1$s LIMIT $3 OFFSET $4$q$, CASE WHEN p_desc THEN 'DESC' ELSE 'ASC' END)
    USING v_q, coalesce(p_show, ''), least(greatest(coalesce(p_limit, 50), 1), 200), greatest(coalesce(p_offset, 0), 0);
END
$$;

-- Archive or restore rows. Returns the ids that changed; a paid workspace is left alone.
CREATE FUNCTION lb_admin_archive(p_admin_hash text, p_kind text, p_ids text[], p_on boolean)
  RETURNS SETOF text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  IF p_kind = 'people' AND p_on THEN
    RETURN QUERY INSERT INTO admin_archives (user_id) SELECT u.id FROM users u WHERE u.id::text = ANY (p_ids) AND u.deleted_at IS NULL
      ON CONFLICT DO NOTHING RETURNING user_id::text;
  ELSIF p_kind = 'people' THEN
    RETURN QUERY DELETE FROM admin_archives a WHERE a.user_id::text = ANY (p_ids) RETURNING a.user_id::text;
  ELSIF p_kind = 'workspaces' AND p_on THEN
    RETURN QUERY INSERT INTO admin_archives (tenant_id) SELECT t.id FROM tenants t WHERE t.id::text = ANY (p_ids)
      AND NOT EXISTS (SELECT 1 FROM entitlements e WHERE e.tenant_id = t.id AND e.plan <> 'free')
      ON CONFLICT DO NOTHING RETURNING tenant_id::text;
  ELSIF p_kind = 'workspaces' THEN
    RETURN QUERY DELETE FROM admin_archives a WHERE a.tenant_id::text = ANY (p_ids) RETURNING a.tenant_id::text;
  ELSIF p_kind = 'health' THEN
    RETURN QUERY UPDATE cron_runs c SET archived_at = CASE WHEN p_on THEN now() END
      WHERE 'cron:' || c.id = ANY (p_ids) AND (c.archived_at IS NULL) = p_on RETURNING 'cron:' || c.id;
    RETURN QUERY UPDATE mail_failures f SET archived_at = CASE WHEN p_on THEN now() END
      WHERE 'mail:' || f.id = ANY (p_ids) AND (f.archived_at IS NULL) = p_on RETURNING 'mail:' || f.id;
  ELSE
    RAISE EXCEPTION 'unknown kind' USING ERRCODE = 'invalid_parameter_value';
  END IF;
END
$$;

-- What deleting these people or workspaces would do, and why some may not be deleted:
-- gone, self, billing (a paid plan, now or before), shared (other people use it), no_owner.
CREATE FUNCTION lb_admin_delete_check(p_admin_hash text, p_kind text, p_ids uuid[])
  RETURNS TABLE (id uuid, label text, owner_id uuid, owner_email text, workspaces bigint, banks bigint, blocked text)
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
      CASE
        WHEN f.label IS NULL THEN 'gone'
        WHEN p_kind = 'people' AND f.id = v_admin THEN 'self'
        WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.tenant_id = ANY (f.tenants))
          OR EXISTS (SELECT 1 FROM entitlements e WHERE e.tenant_id = ANY (f.tenants) AND e.plan <> 'free') THEN 'billing'
        WHEN EXISTS (SELECT 1 FROM user_tenant_memberships m WHERE m.tenant_id = ANY (f.tenants) AND m.active AND m.user_id IS DISTINCT FROM f.owner_id) THEN 'shared'
        WHEN f.owner_id IS NULL THEN 'no_owner'
      END
    FROM full_rows f ORDER BY f.label;
END
$$;

-- A deleted login leaves the archive too.
CREATE FUNCTION lb_user_forget_archive() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM admin_archives WHERE user_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER users_forget_archive AFTER UPDATE OF deleted_at ON users FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION lb_user_forget_archive();

-- As in 0013, except that archived email failures no longer count as problems.
CREATE OR REPLACE FUNCTION lb_admin_health(p_admin_hash text)
  RETURNS TABLE (stripe_last_event_at timestamptz, stripe_events_24h bigint,
    banks_active bigint, banks_needs_relink bigint, banks_with_error bigint, banks_oldest_sync_at timestamptz,
    mail_failures_24h bigint, mail_last_failure_at timestamptz, mail_last_error text,
    checkups_24h bigint, checkups_failed_24h bigint, scheduled_on bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT
    (SELECT max(b.received_at) FROM billing_events b),
    (SELECT count(*) FROM billing_events b WHERE b.received_at > now() - interval '24 hours'),
    (SELECT count(*) FROM connections c WHERE c.status = 'active'),
    (SELECT count(*) FROM connections c WHERE c.status = 'needs_relink'),
    (SELECT count(*) FROM connections c WHERE c.status <> 'removed' AND c.last_error IS NOT NULL),
    (SELECT min(c.last_sync_at) FROM connections c WHERE c.status = 'active'),
    (SELECT count(*) FROM mail_failures f WHERE f.at > now() - interval '24 hours' AND f.archived_at IS NULL),
    (SELECT max(f.at) FROM mail_failures f WHERE f.archived_at IS NULL),
    (SELECT f.error FROM mail_failures f WHERE f.archived_at IS NULL ORDER BY f.at DESC LIMIT 1),
    (SELECT count(*) FROM reviews r WHERE r.run_at > now() - interval '24 hours'),
    (SELECT count(*) FROM reviews r WHERE r.run_at > now() - interval '24 hours' AND r.model_state = 'failed'),
    (SELECT count(*) FROM review_settings rs WHERE rs.live_on);
END
$$;

REVOKE ALL ON FUNCTION lb_looks_like_test, lb_user_forget_archive, lb_admin_people, lb_admin_workspaces, lb_admin_health_log, lb_admin_audit_list, lb_admin_archive, lb_admin_delete_check FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_people, lb_admin_workspaces, lb_admin_health_log, lb_admin_audit_list, lb_admin_archive, lb_admin_delete_check TO lb_app;
