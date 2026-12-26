-- 0026 PLUGIN WAITLIST EMAIL: one campaign email for the people who asked to hear when the
-- WordPress plugin was ready (signup_interests, 0009), and no one else.
--
-- A campaign whose key starts with 'plugin-waitlist-' goes only to them. Everything else about
-- campaigns (0024) is unchanged: sent by hand, at most once, confirmed emails, no opt-outs.

CREATE FUNCTION lb_campaign_reaches(p_campaign text, p_user uuid)
  RETURNS boolean
  LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p_campaign NOT LIKE 'plugin-waitlist-%'
    OR EXISTS (SELECT 1 FROM signup_interests i WHERE i.user_id = p_user AND i.interest = 'plugin')
$$;
REVOKE ALL ON FUNCTION lb_campaign_reaches(text, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION lb_admin_campaign_counts(p_admin_hash text, p_campaign text)
  RETURNS TABLE (waiting bigint, sent bigint, failed bigint, unclear bigint, opted_out bigint, unconfirmed bigint, at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT
    (SELECT count(*) FROM users u
      WHERE u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL
        AND lb_campaign_reaches(p_campaign, u.id)
        AND NOT EXISTS (SELECT 1 FROM marketing_optouts o WHERE o.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = p_campaign AND s.user_id = u.id AND s.status <> 'failed')),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'sent'),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'failed'),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'claimed'),
    (SELECT count(*) FROM marketing_optouts o JOIN users u ON u.id = o.user_id WHERE u.deleted_at IS NULL AND lb_campaign_reaches(p_campaign, u.id)),
    (SELECT count(*) FROM users u WHERE u.deleted_at IS NULL AND u.email_confirmed_at IS NULL AND lb_campaign_reaches(p_campaign, u.id)),
    clock_timestamp();
END
$$;

CREATE OR REPLACE FUNCTION lb_admin_campaign_claim(p_admin_hash text, p_campaign text, p_run_started timestamptz)
  RETURNS TABLE (user_id uuid, email text, name text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid;
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  -- Two sends at once take turns, so neither picks the same person.
  PERFORM pg_advisory_xact_lock(hashtext('campaign:' || p_campaign));
  SELECT u.id INTO v_user FROM users u
    LEFT JOIN campaign_sends s ON s.campaign = p_campaign AND s.user_id = u.id
    WHERE u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL
      AND lb_campaign_reaches(p_campaign, u.id)
      AND NOT EXISTS (SELECT 1 FROM marketing_optouts o WHERE o.user_id = u.id)
      AND (s.user_id IS NULL OR (s.status = 'failed' AND s.claimed_at < p_run_started))
    ORDER BY u.created_at, u.id LIMIT 1;
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO campaign_sends AS cs (campaign, user_id, claimed_at) VALUES (p_campaign, v_user, clock_timestamp())
    ON CONFLICT ON CONSTRAINT campaign_sends_pkey DO UPDATE SET status = 'claimed', claimed_at = clock_timestamp();
  RETURN QUERY SELECT u.id, u.email::text, u.name FROM users u WHERE u.id = v_user;
END
$$;
