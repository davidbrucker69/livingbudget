-- 0024 CAMPAIGN EMAILS: news emails to people with an account, sent by hand from /admin.
--
-- Who gets one: a live login with a confirmed email that has not turned news emails off.
-- Budget Checkup leads (tool_leads) are never included: that form promises the report and
-- nothing else unless they ask.
--
-- Each person gets a campaign at most once: a row is claimed here before the email goes out,
-- one person at a time, so stopping half way or pressing send twice never sends a second
-- copy, and someone who unsubscribes during a send is skipped from then on. Only a send the
-- mail service clearly refused ('failed') may be tried again. The emails' words live in the
-- app; these tables hold ids and outcomes only.

CREATE TABLE marketing_optouts (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE campaign_sends (
  campaign text NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id),
  status text NOT NULL DEFAULT 'claimed',
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign, user_id),
  CONSTRAINT campaign_sends_campaign CHECK (campaign ~ '^[a-z0-9-]{1,60}$'),
  CONSTRAINT campaign_sends_status CHECK (status IN ('claimed', 'sent', 'failed'))
);

-- No grants and no policies: only the definers below touch these tables.
ALTER TABLE marketing_optouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE marketing_optouts, campaign_sends FROM PUBLIC;

-- Counts for the admin page. waiting: would get it on the next send.
CREATE FUNCTION lb_admin_campaign_counts(p_admin_hash text, p_campaign text)
  RETURNS TABLE (waiting bigint, sent bigint, failed bigint, unclear bigint, opted_out bigint, unconfirmed bigint, at timestamptz)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT
    (SELECT count(*) FROM users u
      WHERE u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM marketing_optouts o WHERE o.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = p_campaign AND s.user_id = u.id AND s.status <> 'failed')),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'sent'),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'failed'),
    (SELECT count(*) FROM campaign_sends s WHERE s.campaign = p_campaign AND s.status = 'claimed'),
    (SELECT count(*) FROM marketing_optouts o JOIN users u ON u.id = o.user_id WHERE u.deleted_at IS NULL),
    (SELECT count(*) FROM users u WHERE u.deleted_at IS NULL AND u.email_confirmed_at IS NULL),
    clock_timestamp();
END
$$;

-- Claim the next person for a campaign, or no row when no one is left. A refused send is
-- offered again only to a run that started after it failed (p_run_started).
CREATE FUNCTION lb_admin_campaign_claim(p_admin_hash text, p_campaign text, p_run_started timestamptz)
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

-- How a claimed send went.
CREATE FUNCTION lb_admin_campaign_mark(p_admin_hash text, p_campaign text, p_user uuid, p_status text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  UPDATE campaign_sends s SET status = p_status WHERE s.campaign = p_campaign AND s.user_id = p_user AND s.status = 'claimed';
END
$$;

-- One-click unsubscribe from news emails. The app checks the link's signature first.
CREATE FUNCTION lb_marketing_optout(p_user uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user) THEN
    RETURN false;
  END IF;
  INSERT INTO marketing_optouts (user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION lb_admin_campaign_counts, lb_admin_campaign_claim, lb_admin_campaign_mark, lb_marketing_optout FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_campaign_counts, lb_admin_campaign_claim, lb_admin_campaign_mark, lb_marketing_optout TO lb_app;
