-- 0030 EMAIL MARKETING: campaigns written and scheduled in /admin, an audience with tags and
-- segments, automations, and reports. Builds on 0024 and keeps its promises:
--
--   * Each person gets an email at most once (campaign_sends, one row per email and person).
--   * Only confirmed people who have not unsubscribed get one, checked again as each email goes out.
--   * Budget Checkup leads (tool_leads) are never included. An import skips their addresses too;
--     they can join the news list themselves.
--   * Nothing goes out until an admin sends or schedules it, or turns an automation on.
--
-- The audience is everyone with an account plus people on the news list (news_contacts). One
-- address is one person: an account hides a contact with the same email.
--
-- Access: the admin's own tables open only while app.admin_hash holds a live admin session
-- (lb_admin_live). Everything that reads people or records sends goes through definers.

CREATE FUNCTION lb_admin_live()
  RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT lb_admin_session_user(nullif(current_setting('app.admin_hash', true), '')) IS NOT NULL
$$;

-- ---------- People ----------

-- People on the news list who may have no account. 'pending' has not clicked the link yet.
CREATE TABLE news_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  name text NULL,
  status text NOT NULL DEFAULT 'pending',
  source text NOT NULL,
  confirm_hash text NULL UNIQUE,
  confirm_sent_at timestamptz NULL,
  confirmed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT news_contacts_email CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND char_length(email) <= 254),
  CONSTRAINT news_contacts_name CHECK (name IS NULL OR char_length(name) <= 120),
  CONSTRAINT news_contacts_status CHECK (status IN ('pending', 'subscribed')),
  CONSTRAINT news_contacts_source CHECK (source IN ('form', 'import', 'added')),
  CONSTRAINT news_contacts_hash CHECK (confirm_hash IS NULL OR confirm_hash ~ '^[0-9a-f]{64}$')
);

-- Addresses that must not get news email, kept as SHA-256 so it outlasts a deleted login or
-- contact without keeping the address.
CREATE TABLE email_suppressions (
  email_hash text PRIMARY KEY,
  reason text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_suppressions_reason CHECK (reason IN ('unsubscribed', 'bounced', 'complaint'))
);
INSERT INTO email_suppressions (email_hash, reason, at)
  SELECT lb_sign_in_key(u.email::text), 'unsubscribed', o.at FROM marketing_optouts o JOIN users u ON u.id = o.user_id WHERE u.deleted_at IS NULL;

-- Tags on a login or a contact.
CREATE TABLE member_tags (
  member_id uuid NOT NULL,
  tag text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, tag),
  CONSTRAINT member_tags_tag CHECK (tag = btrim(tag) AND char_length(tag) BETWEEN 1 AND 40)
);
CREATE INDEX member_tags_tag ON member_tags (tag);

-- News form requests by internet address (SHA-256), for a day.
CREATE TABLE news_signup_tries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX news_signup_tries_ip ON news_signup_tries (ip_hash, created_at);

-- Deleting a login also removes its news contact and tags.
CREATE FUNCTION lb_news_forget() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM member_tags t WHERE t.member_id = OLD.id OR t.member_id IN (SELECT c.id FROM news_contacts c WHERE c.email = OLD.email);
  DELETE FROM news_contacts c WHERE c.email = OLD.email;
  RETURN NEW;
END
$$;
CREATE TRIGGER users_news_forget AFTER UPDATE OF deleted_at ON users
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION lb_news_forget();

-- Everyone, one row per address. alt_id is the contact with the same email as a login, so a
-- person who joined the list first and signed up later keeps their tags and never gets the
-- same email twice.
CREATE VIEW news_members AS
  SELECT u.id AS member_id, c.id AS alt_id, 'account'::text AS kind, u.email::text AS email, u.name AS name, u.created_at AS joined_at,
    coalesce(u.email_confirmed_at, CASE WHEN c.status = 'subscribed' THEN c.confirmed_at END) AS confirmed_at,
    CASE
      WHEN s.reason IS NOT NULL THEN s.reason
      WHEN EXISTS (SELECT 1 FROM marketing_optouts o WHERE o.user_id = u.id) THEN 'unsubscribed'
      WHEN u.email_confirmed_at IS NULL AND c.status IS DISTINCT FROM 'subscribed' THEN 'unconfirmed'
      ELSE 'subscribed'
    END AS status
  FROM users u
  LEFT JOIN news_contacts c ON c.email = u.email
  LEFT JOIN email_suppressions s ON s.email_hash = lb_sign_in_key(u.email::text)
  WHERE u.deleted_at IS NULL
  UNION ALL
  SELECT c.id, NULL::uuid, 'contact'::text, c.email::text, c.name, c.created_at, c.confirmed_at,
    CASE WHEN s.reason IS NOT NULL THEN s.reason WHEN c.status = 'pending' THEN 'unconfirmed' ELSE 'subscribed' END
  FROM news_contacts c
  LEFT JOIN email_suppressions s ON s.email_hash = lb_sign_in_key(c.email::text)
  WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.email = c.email AND u.deleted_at IS NULL);

-- ---------- Emails, segments, automations ----------

-- rules: {"match":"all"|"any","rules":[{"field","op":"is"|"not","value"}]}
CREATE TABLE email_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  rules jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_segments_name CHECK (char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT email_segments_rules CHECK (jsonb_typeof(rules) = 'object' AND rules->>'match' IN ('all', 'any') AND jsonb_typeof(rules->'rules') = 'array' AND pg_column_size(rules) <= 8192)
);

CREATE TABLE email_automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  -- account: confirmed their login's email. subscribed: joined the news list with the form.
  -- tag: got the tag in trigger_value. quiet: not seen for trigger_value days.
  trigger text NOT NULL,
  trigger_value text NULL,
  segment_id uuid NULL REFERENCES email_segments (id),
  is_on boolean NOT NULL DEFAULT false,
  -- Only people who set it off from this time on are included.
  activated_at timestamptz NULL,
  archived_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_automations_name CHECK (char_length(name) BETWEEN 1 AND 80),
  CONSTRAINT email_automations_trigger CHECK (
    (trigger IN ('account', 'subscribed') AND trigger_value IS NULL)
    OR (trigger = 'tag' AND char_length(trigger_value) BETWEEN 1 AND 40)
    OR (trigger = 'quiet' AND trigger_value ~ '^[1-9][0-9]{0,2}$')),
  CONSTRAINT email_automations_on CHECK (NOT is_on OR (activated_at IS NOT NULL AND archived_at IS NULL))
);

CREATE TABLE emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The name campaign_sends knows it by.
  key text NOT NULL UNIQUE,
  kind text NOT NULL,
  name text NOT NULL,
  subject text NOT NULL DEFAULT '',
  -- A second subject for half the people, to see which gets more opens.
  subject_b text NOT NULL DEFAULT '',
  preview text NOT NULL DEFAULT '',
  blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  why text NOT NULL DEFAULT '',
  segment_id uuid NULL REFERENCES email_segments (id),
  -- Who it went to, kept after the segment changes or is deleted.
  sent_to text NULL,
  status text NOT NULL DEFAULT 'draft',
  scheduled_at timestamptz NULL,
  started_at timestamptz NULL,
  finished_at timestamptz NULL,
  archived_at timestamptz NULL,
  automation_id uuid NULL REFERENCES email_automations (id) ON DELETE CASCADE,
  position integer NULL,
  delay_days integer NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emails_key CHECK (key ~ '^[a-z0-9-]{1,60}$'),
  CONSTRAINT emails_kind CHECK (kind IN ('campaign', 'step', 'template')),
  CONSTRAINT emails_name CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT emails_words CHECK (char_length(subject) <= 200 AND char_length(subject_b) <= 200 AND char_length(preview) <= 250 AND char_length(why) <= 300),
  CONSTRAINT emails_blocks CHECK (jsonb_typeof(blocks) = 'array' AND pg_column_size(blocks) <= 262144),
  CONSTRAINT emails_status CHECK (status IN ('draft', 'scheduled', 'sending', 'paused', 'sent') AND (kind = 'campaign' OR status = 'draft')),
  CONSTRAINT emails_scheduled CHECK (status <> 'scheduled' OR scheduled_at IS NOT NULL),
  CONSTRAINT emails_archived CHECK (archived_at IS NULL OR status NOT IN ('scheduled', 'sending')),
  CONSTRAINT emails_step CHECK ((kind = 'step') = (automation_id IS NOT NULL AND position IS NOT NULL AND delay_days IS NOT NULL) AND (delay_days IS NULL OR delay_days BETWEEN 0 AND 365)),
  CONSTRAINT emails_step_once UNIQUE (automation_id, position)
);

-- Pictures used in emails, served from the site.
CREATE TABLE email_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  mime text NOT NULL,
  bytes bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_images_name CHECK (char_length(name) BETWEEN 1 AND 120),
  CONSTRAINT email_images_mime CHECK (mime IN ('image/png', 'image/jpeg', 'image/gif')),
  CONSTRAINT email_images_size CHECK (octet_length(bytes) BETWEEN 1 AND 2097152)
);

-- The admin's own tables: open only to a live admin session.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['news_contacts', 'member_tags', 'email_segments', 'email_automations', 'emails', 'email_images'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', t);
    EXECUTE format('CREATE POLICY admin_only ON %I USING ((SELECT lb_admin_live())) WITH CHECK ((SELECT lb_admin_live()))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO lb_app', t);
  END LOOP;
END
$$;

-- ---------- Sends ----------

-- A send can now be to a contact as well as a login, wait in line, and carry its results.
ALTER TABLE campaign_sends DROP CONSTRAINT campaign_sends_user_id_fkey;
ALTER TABLE campaign_sends DROP CONSTRAINT campaign_sends_status;
ALTER TABLE campaign_sends ADD CONSTRAINT campaign_sends_status CHECK (status IN ('queued', 'claimed', 'sent', 'failed'));
ALTER TABLE campaign_sends
  ADD COLUMN variant text NOT NULL DEFAULT 'a',
  ADD COLUMN tries integer NOT NULL DEFAULT 0,
  ADD COLUMN sent_at timestamptz NULL,
  ADD COLUMN delivered_at timestamptz NULL,
  ADD COLUMN opened_at timestamptz NULL,
  ADD COLUMN opens integer NOT NULL DEFAULT 0,
  ADD COLUMN clicked_at timestamptz NULL,
  ADD COLUMN clicks integer NOT NULL DEFAULT 0,
  ADD COLUMN bounced_at timestamptz NULL,
  ADD COLUMN complained_at timestamptz NULL,
  ADD COLUMN unsubscribed_at timestamptz NULL,
  ADD CONSTRAINT campaign_sends_variant CHECK (variant IN ('a', 'b'));
UPDATE campaign_sends SET sent_at = claimed_at WHERE status = 'sent';
CREATE INDEX campaign_sends_line ON campaign_sends (campaign, claimed_at) WHERE status IN ('queued', 'failed');
CREATE INDEX campaign_sends_user ON campaign_sends (user_id);

CREATE TABLE email_clicks (
  campaign text NOT NULL,
  user_id uuid NOT NULL,
  url text NOT NULL,
  clicks integer NOT NULL DEFAULT 1,
  PRIMARY KEY (campaign, user_id, url),
  CONSTRAINT email_clicks_url CHECK (char_length(url) <= 2000)
);

-- No grants and no policies: only definers touch these.
ALTER TABLE email_suppressions ENABLE ROW LEVEL SECURITY;
ALTER TABLE news_signup_tries ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_clicks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE email_suppressions, news_signup_tries, email_clicks, news_members FROM PUBLIC;

-- The page before this one sends through lb_admin_campaign_claim until the new version is up.
-- It must honor the new do-not-email list too. Those three functions can go in a later migration.
CREATE OR REPLACE FUNCTION lb_campaign_reaches(p_campaign text, p_user uuid)
  RETURNS boolean
  LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT (p_campaign NOT LIKE 'plugin-waitlist-%'
      OR EXISTS (SELECT 1 FROM signup_interests i WHERE i.user_id = p_user AND i.interest = 'plugin'))
    AND NOT EXISTS (SELECT 1 FROM users u JOIN email_suppressions s ON s.email_hash = lb_sign_in_key(u.email::text) WHERE u.id = p_user)
$$;

-- The person a send was made out to, now: a contact who has since opened an account is that account.
CREATE FUNCTION lb_news_current(p_member uuid)
  RETURNS uuid
  LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce((SELECT u.id FROM news_contacts c JOIN users u ON u.email = c.email AND u.deleted_at IS NULL WHERE c.id = p_member), p_member)
$$;

-- When a login was last seen in the app.
CREATE FUNCTION lb_news_seen(p_user uuid)
  RETURNS timestamptz
  LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT max(greatest(s.created_at, s.last_seen_at)) FROM sessions s WHERE s.user_id = p_user
$$;

-- One segment rule for one person. An unknown field stops the send rather than reach everyone.
CREATE FUNCTION lb_news_rule(m news_members, r jsonb)
  RETURNS boolean
  LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v text := r->>'value';
  hit boolean;
BEGIN
  CASE r->>'field'
    WHEN 'kind' THEN
      hit := m.kind = v;
    WHEN 'plan' THEN
      IF v = 'free' THEN
        hit := m.kind = 'account' AND NOT EXISTS (SELECT 1 FROM user_tenant_memberships t JOIN entitlements e ON e.tenant_id = t.tenant_id
          WHERE t.user_id = m.member_id AND t.active AND t.role = 'owner' AND e.plan <> 'free' AND e.status IN ('active', 'past_due'));
      ELSE
        hit := EXISTS (SELECT 1 FROM user_tenant_memberships t JOIN entitlements e ON e.tenant_id = t.tenant_id
          WHERE t.user_id = m.member_id AND t.active AND t.role = 'owner' AND e.status IN ('active', 'past_due')
            AND (e.plan = v OR (v = 'paid' AND e.plan <> 'free')));
      END IF;
    WHEN 'workspace' THEN
      hit := EXISTS (SELECT 1 FROM user_tenant_memberships t JOIN tenants n ON n.id = t.tenant_id WHERE t.user_id = m.member_id AND t.active AND n.mode = v);
    WHEN 'interest' THEN
      hit := EXISTS (SELECT 1 FROM signup_interests i WHERE i.user_id = m.member_id AND i.interest = v);
    WHEN 'joined' THEN
      hit := m.joined_at > now() - make_interval(days => v::int);
    WHEN 'seen' THEN
      hit := coalesce(lb_news_seen(m.member_id) > now() - make_interval(days => v::int), false);
    WHEN 'tag' THEN
      hit := EXISTS (SELECT 1 FROM member_tags t WHERE t.tag = v AND t.member_id IN (m.member_id, m.alt_id));
    WHEN 'got' THEN
      hit := EXISTS (SELECT 1 FROM campaign_sends s WHERE s.user_id IN (m.member_id, m.alt_id) AND s.status = 'sent' AND (v = 'any' OR s.campaign = v));
    WHEN 'opened' THEN
      hit := EXISTS (SELECT 1 FROM campaign_sends s WHERE s.user_id IN (m.member_id, m.alt_id) AND s.opened_at IS NOT NULL AND (v = 'any' OR s.campaign = v));
    WHEN 'clicked' THEN
      hit := EXISTS (SELECT 1 FROM campaign_sends s WHERE s.user_id IN (m.member_id, m.alt_id) AND s.clicked_at IS NOT NULL AND (v = 'any' OR s.campaign = v));
    ELSE
      RAISE EXCEPTION 'unknown segment rule: %', r->>'field';
  END CASE;
  RETURN CASE r->>'op' WHEN 'is' THEN hit WHEN 'not' THEN NOT hit END;
END
$$;

-- No rules means everyone.
CREATE FUNCTION lb_news_match(m news_members, p_rules jsonb)
  RETURNS boolean
  LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  r jsonb;
  v_any boolean := p_rules->>'match' = 'any';
BEGIN
  IF p_rules IS NULL OR jsonb_array_length(p_rules->'rules') = 0 THEN
    RETURN true;
  END IF;
  FOR r IN SELECT x FROM jsonb_array_elements(p_rules->'rules') x LOOP
    IF lb_news_rule(m, r) THEN
      IF v_any THEN RETURN true; END IF;
    ELSIF NOT v_any THEN
      RETURN false;
    END IF;
  END LOOP;
  RETURN NOT v_any;
END
$$;

-- When a person set an automation off, or null.
CREATE FUNCTION lb_news_trigger_at(m news_members, a email_automations)
  RETURNS timestamptz
  LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  v timestamptz;
BEGIN
  CASE a.trigger
    WHEN 'account' THEN
      SELECT u.email_confirmed_at INTO v FROM users u WHERE u.id = m.member_id;
    WHEN 'subscribed' THEN
      SELECT c.confirmed_at INTO v FROM news_contacts c WHERE c.id IN (m.member_id, m.alt_id) AND c.source = 'form' AND c.status = 'subscribed';
    WHEN 'tag' THEN
      SELECT min(t.created_at) INTO v FROM member_tags t WHERE t.member_id IN (m.member_id, m.alt_id) AND t.tag = a.trigger_value;
    WHEN 'quiet' THEN
      v := lb_news_seen(m.member_id) + make_interval(days => a.trigger_value::int);
      -- Seen again since: no longer quiet, so the rest of the series stops.
      IF v > now() THEN v := NULL; END IF;
  END CASE;
  RETURN v;
END
$$;

-- Put people in line for everything that is due, and list the emails with someone in line.
-- A campaign's people are picked once, when it starts. Called by the scheduler.
CREATE FUNCTION lb_email_due()
  RETURNS TABLE (id uuid, key text, kind text, subject text, subject_b text, preview text, blocks jsonb, why text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e emails%ROWTYPE;
  a email_automations%ROWTYPE;
  v_rules jsonb;
  v_prev text;
BEGIN
  -- Two schedulers at once take turns.
  PERFORM pg_advisory_xact_lock(hashtext('email_due'));
  FOR e IN SELECT x.* FROM emails x WHERE x.kind = 'campaign' AND x.status = 'scheduled' AND x.scheduled_at <= now() ORDER BY x.scheduled_at FOR UPDATE LOOP
    SELECT g.rules INTO v_rules FROM email_segments g WHERE g.id = e.segment_id;
    INSERT INTO campaign_sends (campaign, user_id, status, claimed_at, variant)
      SELECT e.key, m.member_id, 'queued', clock_timestamp(),
        CASE WHEN e.subject_b <> '' AND row_number() OVER (ORDER BY random()) % 2 = 0 THEN 'b' ELSE 'a' END
      FROM news_members m
      WHERE m.status = 'subscribed' AND lb_news_match(m, v_rules)
        AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = e.key AND s.user_id = m.alt_id)
      ON CONFLICT DO NOTHING;
    UPDATE emails x SET status = 'sending', started_at = now(),
      sent_to = coalesce((SELECT g.name FROM email_segments g WHERE g.id = e.segment_id), 'Everyone') WHERE x.id = e.id;
  END LOOP;

  FOR a IN SELECT x.* FROM email_automations x WHERE x.is_on LOOP
    SELECT g.rules INTO v_rules FROM email_segments g WHERE g.id = a.segment_id;
    v_prev := NULL;
    FOR e IN SELECT x.* FROM emails x WHERE x.automation_id = a.id ORDER BY x.position LOOP
      -- Later emails wait for the one before. One that came due while the automation was
      -- off, or before this email was added, is left out rather than sent late.
      INSERT INTO campaign_sends (campaign, user_id, status, claimed_at, variant)
        SELECT e.key, m.member_id, 'queued', clock_timestamp(),
          CASE WHEN e.subject_b <> '' AND random() < 0.5 THEN 'b' ELSE 'a' END
        FROM news_members m
        CROSS JOIN LATERAL (SELECT lb_news_trigger_at(m, a) AS at) t
        LEFT JOIN LATERAL (SELECT max(s.sent_at) AS at FROM campaign_sends s
          WHERE s.campaign = v_prev AND s.user_id IN (m.member_id, m.alt_id) AND s.status = 'sent') p ON true
        WHERE m.status = 'subscribed' AND t.at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = e.key AND s.user_id IN (m.member_id, m.alt_id))
          AND CASE WHEN v_prev IS NULL
            THEN t.at >= a.activated_at AND t.at + make_interval(days => e.delay_days) <= now()
            ELSE p.at + make_interval(days => e.delay_days) BETWEEN greatest(a.activated_at, e.created_at) AND now() END
          AND lb_news_match(m, v_rules)
        ON CONFLICT DO NOTHING;
      v_prev := e.key;
    END LOOP;
  END LOOP;

  RETURN QUERY SELECT x.id, x.key, x.kind, x.subject, x.subject_b, x.preview, x.blocks, x.why FROM emails x
    LEFT JOIN email_automations w ON w.id = x.automation_id
    WHERE (x.kind = 'campaign' AND x.status = 'sending')
      OR (x.kind = 'step' AND w.is_on AND EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = x.key AND (s.status = 'queued' OR (s.status = 'failed' AND s.tries < 3))))
    ORDER BY x.scheduled_at NULLS FIRST, x.position;
END
$$;

-- Take the next person in line for one email, or no row. Someone who unsubscribed since
-- joining the line is dropped from it. A refused send is offered again only to a later run,
-- three tries in all.
CREATE FUNCTION lb_email_claim(p_id uuid, p_run_started timestamptz)
  RETURNS TABLE (member_id uuid, email text, name text, variant text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_key text;
  v_send campaign_sends%ROWTYPE;
  v_now uuid;
BEGIN
  SELECT x.key INTO v_key FROM emails x LEFT JOIN email_automations w ON w.id = x.automation_id
    WHERE x.id = p_id AND ((x.kind = 'campaign' AND x.status = 'sending') OR (x.kind = 'step' AND w.is_on));
  IF v_key IS NULL THEN
    RETURN;
  END IF;
  LOOP
    SELECT s.* INTO v_send FROM campaign_sends s
      WHERE s.campaign = v_key AND s.claimed_at < p_run_started AND (s.status = 'queued' OR (s.status = 'failed' AND s.tries < 3))
      ORDER BY s.claimed_at, s.user_id LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
      RETURN;
    END IF;
    v_now := lb_news_current(v_send.user_id);
    IF EXISTS (SELECT 1 FROM news_members m WHERE m.member_id = v_now AND m.status = 'subscribed') THEN
      UPDATE campaign_sends s SET status = 'claimed', claimed_at = clock_timestamp(), tries = s.tries + 1
        WHERE s.campaign = v_key AND s.user_id = v_send.user_id;
      RETURN QUERY SELECT v_send.user_id, m.email, m.name, v_send.variant FROM news_members m WHERE m.member_id = v_now;
      RETURN;
    END IF;
    DELETE FROM campaign_sends s WHERE s.campaign = v_key AND s.user_id = v_send.user_id;
  END LOOP;
END
$$;

-- How a claimed send went. 'queued' puts it back in line, uncounted, when the mail service
-- itself had a problem.
CREATE FUNCTION lb_email_mark(p_key text, p_member uuid, p_status text)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE campaign_sends s SET status = p_status,
      sent_at = CASE WHEN p_status = 'sent' THEN clock_timestamp() END,
      claimed_at = CASE WHEN p_status = 'queued' THEN clock_timestamp() ELSE s.claimed_at END,
      tries = CASE WHEN p_status = 'queued' THEN s.tries - 1 ELSE s.tries END
    WHERE s.campaign = p_key AND s.user_id = p_member AND s.status = 'claimed' AND p_status IN ('sent', 'failed', 'queued')
$$;

-- A campaign with no one left in line is done.
CREATE FUNCTION lb_email_finish(p_id uuid)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE emails x SET status = 'sent', finished_at = now()
    WHERE x.id = p_id AND x.kind = 'campaign' AND x.status = 'sending'
      AND NOT EXISTS (SELECT 1 FROM campaign_sends s WHERE s.campaign = x.key AND (s.status = 'queued' OR (s.status = 'failed' AND s.tries < 3)));
  RETURN FOUND;
END
$$;

-- What happened to a sent email: opened, clicked, or word from the mail service. The app
-- checks the link's or the webhook's signature first.
CREATE FUNCTION lb_email_event(p_key text, p_member uuid, p_kind text, p_url text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE campaign_sends s SET
      delivered_at = CASE WHEN p_kind IN ('delivered', 'open', 'click') THEN coalesce(s.delivered_at, now()) ELSE s.delivered_at END,
      -- A click means it was opened, even when pictures are off.
      opened_at = CASE WHEN p_kind IN ('open', 'click') THEN coalesce(s.opened_at, now()) ELSE s.opened_at END,
      opens = s.opens + (p_kind = 'open')::int,
      clicked_at = CASE WHEN p_kind = 'click' THEN coalesce(s.clicked_at, now()) ELSE s.clicked_at END,
      clicks = s.clicks + (p_kind = 'click')::int,
      bounced_at = CASE WHEN p_kind = 'bounce' THEN coalesce(s.bounced_at, now()) ELSE s.bounced_at END,
      complained_at = CASE WHEN p_kind = 'complaint' THEN coalesce(s.complained_at, now()) ELSE s.complained_at END,
      -- Taken by the mail service, then not sent on: it is not tried again.
      status = CASE WHEN p_kind = 'dropped' THEN 'failed' ELSE s.status END,
      tries = CASE WHEN p_kind = 'dropped' THEN 3 ELSE s.tries END
    WHERE s.campaign = p_key AND s.user_id = p_member AND s.status IN ('sent', 'claimed');
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF p_kind = 'click' AND p_url IS NOT NULL THEN
    INSERT INTO email_clicks AS c (campaign, user_id, url) VALUES (p_key, p_member, left(p_url, 2000))
      ON CONFLICT (campaign, user_id, url) DO UPDATE SET clicks = c.clicks + 1;
  ELSIF p_kind IN ('bounce', 'complaint') THEN
    INSERT INTO email_suppressions (email_hash, reason)
      SELECT lb_sign_in_key(m.email), CASE p_kind WHEN 'bounce' THEN 'bounced' ELSE 'complaint' END FROM news_members m WHERE m.member_id = lb_news_current(p_member)
      ON CONFLICT (email_hash) DO NOTHING;
  END IF;
END
$$;

-- ---------- Joining and leaving ----------

-- Unsubscribe a login or a contact, noting which email did it when known.
CREATE FUNCTION lb_news_unsubscribe(p_member uuid, p_key text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email text;
BEGIN
  SELECT u.email::text INTO v_email FROM users u WHERE u.id = p_member;
  IF FOUND THEN
    INSERT INTO marketing_optouts (user_id) VALUES (p_member) ON CONFLICT (user_id) DO NOTHING;
  ELSE
    SELECT c.email::text INTO v_email FROM news_contacts c WHERE c.id = p_member;
    IF NOT FOUND THEN
      RETURN false;
    END IF;
  END IF;
  INSERT INTO email_suppressions (email_hash, reason) VALUES (lb_sign_in_key(v_email), 'unsubscribed') ON CONFLICT (email_hash) DO NOTHING;
  UPDATE campaign_sends s SET unsubscribed_at = coalesce(s.unsubscribed_at, now()) WHERE s.campaign = p_key AND s.user_id = p_member AND s.status = 'sent';
  RETURN true;
END
$$;

-- Ask to join the news list. True when a confirming email should go out: not for someone who
-- already gets news, asked in the last 10 minutes, or whose address asked 10 times in an hour.
CREATE FUNCTION lb_news_signup(p_email text, p_name text, p_hash text, p_ip text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email citext := lower(btrim(p_email));
  v_ip text := lb_sign_in_key(coalesce(nullif(btrim(p_ip), ''), 'unknown'));
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('news_ip:' || v_ip, 0));
  DELETE FROM news_signup_tries t WHERE t.created_at < clock_timestamp() - interval '1 day';
  IF (SELECT count(*) FROM news_signup_tries t WHERE t.ip_hash = v_ip AND t.created_at > clock_timestamp() - interval '1 hour') >= 10 THEN
    RETURN false;
  END IF;
  INSERT INTO news_signup_tries (ip_hash) VALUES (v_ip);
  -- Requests nobody confirmed are not kept.
  DELETE FROM news_contacts c WHERE c.status = 'pending' AND c.confirm_sent_at < now() - interval '30 days';
  IF EXISTS (SELECT 1 FROM news_members m WHERE lower(m.email) = v_email::text AND m.status = 'subscribed') THEN
    RETURN false;
  END IF;
  INSERT INTO news_contacts AS c (email, name, source, confirm_hash, confirm_sent_at)
    VALUES (v_email, nullif(left(btrim(p_name), 120), ''), 'form', p_hash, now())
    ON CONFLICT (email) DO UPDATE SET confirm_hash = EXCLUDED.confirm_hash, confirm_sent_at = now(), name = coalesce(EXCLUDED.name, c.name)
      WHERE c.confirm_sent_at IS NULL OR c.confirm_sent_at < now() - interval '10 minutes';
  RETURN FOUND;
END
$$;

-- The link in that email, good for 7 days: the person asked, so an earlier unsubscribe ends.
CREATE FUNCTION lb_news_confirm(p_hash text)
  RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email citext;
BEGIN
  UPDATE news_contacts c SET status = 'subscribed', source = 'form', confirmed_at = now(), confirm_hash = NULL
    WHERE c.confirm_hash = p_hash AND c.confirm_sent_at > now() - interval '7 days' RETURNING c.email INTO v_email;
  IF v_email IS NULL THEN
    RETURN false;
  END IF;
  DELETE FROM email_suppressions s WHERE s.email_hash = lb_sign_in_key(v_email::text);
  DELETE FROM marketing_optouts o USING users u WHERE u.id = o.user_id AND u.email = v_email;
  RETURN true;
END
$$;

CREATE FUNCTION lb_email_image(p_id uuid)
  RETURNS TABLE (mime text, bytes bytea)
  LANGUAGE sql SECURITY DEFINER SET search_path = public STABLE AS $$
  SELECT i.mime, i.bytes FROM email_images i WHERE i.id = p_id
$$;

-- ---------- Admin reads and actions on people ----------

CREATE FUNCTION lb_admin_news_people(p_admin_hash text, p_search text, p_status text, p_rules jsonb, p_sort text, p_desc boolean, p_limit integer, p_offset integer)
  RETURNS TABLE (member_id uuid, kind text, email text, name text, joined_at timestamptz, status text, tags text[], total bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
DECLARE
  v_q text := lower(nullif(btrim(coalesce(p_search, '')), ''));
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT m.member_id, m.kind, m.email, m.name, m.joined_at, m.status,
      ARRAY(SELECT DISTINCT t.tag FROM member_tags t WHERE t.member_id IN (m.member_id, m.alt_id) ORDER BY t.tag),
      count(*) OVER ()
    FROM news_members m
    WHERE (v_q IS NULL OR strpos(lower(m.email), v_q) > 0 OR strpos(lower(coalesce(m.name, '')), v_q) > 0)
      AND (p_status IS NULL OR m.status = p_status OR (p_status = 'bounced' AND m.status = 'complaint'))
      AND lb_news_match(m, p_rules)
    ORDER BY
      CASE WHEN p_desc THEN CASE p_sort WHEN 'email' THEN lower(m.email) WHEN 'name' THEN lower(m.name) END END DESC NULLS LAST,
      CASE WHEN NOT p_desc THEN CASE p_sort WHEN 'email' THEN lower(m.email) WHEN 'name' THEN lower(m.name) END END ASC NULLS LAST,
      CASE WHEN p_desc THEN m.joined_at END DESC, m.joined_at, m.member_id
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 50000) OFFSET greatest(coalesce(p_offset, 0), 0);
END
$$;

-- People by status, for everyone matching the rules.
CREATE FUNCTION lb_admin_news_counts(p_admin_hash text, p_rules jsonb)
  RETURNS TABLE (status text, n bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT m.status, count(*) FROM news_members m WHERE lb_news_match(m, p_rules) GROUP BY m.status;
END
$$;

-- Add people who asked for news. rows: [{"email","name"}], addresses already checked for shape.
-- Someone unsubscribed, bounced or on the Budget Checkup lead list is left out.
CREATE FUNCTION lb_admin_news_import(p_admin_hash text, p_rows jsonb, p_source text, p_tags text[])
  RETURNS TABLE (added bigint, already bigint, blocked bigint, leads bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_id uuid;
  v_kind text;
  v_status text;
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  added := 0; already := 0; blocked := 0; leads := 0;
  FOR r IN SELECT DISTINCT ON (lower(x->>'email')) lower(x->>'email') AS email, nullif(left(btrim(x->>'name'), 120), '') AS name FROM jsonb_array_elements(p_rows) x LOOP
    v_id := NULL;
    SELECT m.member_id, m.kind, m.status INTO v_id, v_kind, v_status FROM news_members m WHERE lower(m.email) = r.email;
    IF EXISTS (SELECT 1 FROM email_suppressions s WHERE s.email_hash = lb_sign_in_key(r.email)) OR v_status IN ('unsubscribed', 'bounced', 'complaint') THEN
      blocked := blocked + 1;
      CONTINUE;
    END IF;
    IF v_id IS NOT NULL AND v_status = 'subscribed' THEN
      already := already + 1;
    ELSIF EXISTS (SELECT 1 FROM tool_leads l WHERE l.email = r.email) THEN
      leads := leads + 1;
      CONTINUE;
    ELSE
      INSERT INTO news_contacts AS c (email, name, status, source, confirmed_at) VALUES (r.email, r.name, 'subscribed', p_source, now())
        ON CONFLICT (email) DO UPDATE SET status = 'subscribed', source = EXCLUDED.source, confirmed_at = now(), confirm_hash = NULL, name = coalesce(c.name, EXCLUDED.name)
        RETURNING c.id INTO v_id;
      added := added + 1;
    END IF;
    INSERT INTO member_tags (member_id, tag) SELECT v_id, t FROM unnest(p_tags) t ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NEXT;
END
$$;

CREATE FUNCTION lb_admin_news_unsubscribe(p_admin_hash text, p_members uuid[])
  RETURNS bigint
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN (SELECT count(*) FILTER (WHERE lb_news_unsubscribe(m, NULL)) FROM unnest(p_members) m);
END
$$;

-- Take tags off people, whether they sit on the login or on its contact.
CREATE FUNCTION lb_admin_news_untag(p_admin_hash text, p_members uuid[], p_tag text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  DELETE FROM member_tags t USING news_members m WHERE m.member_id = ANY (p_members) AND t.member_id IN (m.member_id, m.alt_id) AND t.tag = p_tag;
END
$$;

-- Results by email and subject version.
CREATE FUNCTION lb_admin_news_results(p_admin_hash text, p_key text)
  RETURNS TABLE (campaign text, variant text, waiting bigint, sent bigint, failed bigint, unclear bigint, delivered bigint, opened bigint, clicked bigint,
    bounced bigint, complained bigint, unsubscribed bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT s.campaign, s.variant,
      count(*) FILTER (WHERE s.status = 'queued' OR (s.status = 'failed' AND s.tries < 3)),
      count(*) FILTER (WHERE s.status = 'sent'),
      count(*) FILTER (WHERE s.status = 'failed' AND s.tries >= 3),
      count(*) FILTER (WHERE s.status = 'claimed'),
      count(s.delivered_at), count(s.opened_at), count(s.clicked_at), count(s.bounced_at), count(s.complained_at), count(s.unsubscribed_at)
    FROM campaign_sends s WHERE p_key IS NULL OR s.campaign = p_key GROUP BY s.campaign, s.variant ORDER BY s.campaign, s.variant;
END
$$;

CREATE FUNCTION lb_admin_news_links(p_admin_hash text, p_key text)
  RETURNS TABLE (url text, people bigint, clicks bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT c.url, count(*), sum(c.clicks)::bigint FROM email_clicks c WHERE c.campaign = p_key GROUP BY c.url ORDER BY 2 DESC, 1 LIMIT 50;
END
$$;

CREATE FUNCTION lb_admin_news_recipients(p_admin_hash text, p_key text, p_limit integer)
  RETURNS TABLE (email text, status text, sent_at timestamptz, opens integer, clicks integer, opened boolean, bounced boolean, complained boolean, unsubscribed boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public STABLE AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  RETURN QUERY SELECT coalesce(m.email, 'No longer here'), s.status, s.sent_at, s.opens, s.clicks,
      s.opened_at IS NOT NULL, s.bounced_at IS NOT NULL, s.complained_at IS NOT NULL, s.unsubscribed_at IS NOT NULL
    FROM campaign_sends s LEFT JOIN news_members m ON m.member_id = lb_news_current(s.user_id)
    WHERE s.campaign = p_key ORDER BY s.clicks DESC, s.opens DESC, m.email LIMIT least(greatest(coalesce(p_limit, 200), 1), 1000);
END
$$;

-- Turning an automation off, or stopping a paused campaign, takes its waiting people out of line.
CREATE FUNCTION lb_admin_news_clear_line(p_admin_hash text, p_keys text[])
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lb_admin_require(p_admin_hash);
  DELETE FROM campaign_sends s WHERE s.campaign = ANY (p_keys) AND s.status = 'queued';
  UPDATE campaign_sends s SET tries = 3 WHERE s.campaign = ANY (p_keys) AND s.status = 'failed';
END
$$;

REVOKE ALL ON FUNCTION lb_admin_live, lb_news_forget, lb_news_current, lb_news_seen, lb_news_rule, lb_news_match, lb_news_trigger_at, lb_email_due, lb_email_claim, lb_email_mark,
  lb_email_finish, lb_email_event, lb_news_unsubscribe, lb_news_signup, lb_news_confirm, lb_email_image, lb_admin_news_people, lb_admin_news_counts,
  lb_admin_news_import, lb_admin_news_unsubscribe, lb_admin_news_untag, lb_admin_news_results, lb_admin_news_links, lb_admin_news_recipients,
  lb_admin_news_clear_line FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_admin_live, lb_email_due, lb_email_claim, lb_email_mark, lb_email_finish, lb_email_event, lb_news_unsubscribe, lb_news_signup,
  lb_news_confirm, lb_email_image, lb_admin_news_people, lb_admin_news_counts, lb_admin_news_import, lb_admin_news_unsubscribe, lb_admin_news_untag,
  lb_admin_news_results, lb_admin_news_links, lb_admin_news_recipients, lb_admin_news_clear_line TO lb_app;

-- ---------- The emails already written ----------

-- The three emails that lived in the app's code (0024, 0026), as drafts under the same keys, so
-- anyone who already got one never gets it again. One that already went out is kept as sent.
INSERT INTO email_segments (name, rules) VALUES
  ('People with an account', '{"match":"all","rules":[{"field":"kind","op":"is","value":"account"}]}'),
  ('Plugin waitlist', '{"match":"all","rules":[{"field":"interest","op":"is","value":"plugin"}]}');

INSERT INTO emails (key, kind, name, subject, preview, blocks, why, segment_id) VALUES
  ('new-year-2027-1', 'campaign', 'New Year 1, planned for Monday, January 4', 'Start the year from what you really spend', 'Three steps to a plan you can keep.',
   $j$[{"t":"text","text":"Hi {first name},"},
       {"t":"text","text":"A new year is a good time to give your budget a fresh start. You do not have to guess at the numbers."},
       {"t":"list","ordered":true,"items":["Download October, November, and December from your bank or card website and import the files.","Check that your fixed bills are right, and put in your best guess for the rest.","Run a checkup. It compares your plan with what you really spent and shows the math. Accept each change, type your own number, or decline."]},
       {"t":"button","label":"Open my budget","url":"/app"},
       {"t":"text","text":"Not on a paid plan? Your household can use Living Budget free, with no card needed. Paid plans start with a 30-day free trial, which needs a card. After that, Personal is $4.99/mo or $48.00/yr unless you cancel."},
       {"t":"text","text":"Questions? Reply to this email."},
       {"t":"text","text":"Living Budget. Built for Life."}]$j$::jsonb,
   '', (SELECT id FROM email_segments WHERE name = 'People with an account')),
  ('new-year-2027-2', 'campaign', 'New Year 2, planned for Monday, January 11', 'One hard week is not a failed budget', 'Look at the real number, then decide.',
   $j$[{"t":"text","text":"Hi {first name},"},
       {"t":"text","text":"If the first days of January already went over plan, that is useful to know. It is not a reason to quit."},
       {"t":"text","text":"Pick the one category that is furthest off. Then choose: raise the plan to match real life, or change one habit this month. Either answer is fine, as long as it is yours."},
       {"t":"text","text":"Want a quick look first? The free Budget Checkup shows the gap in each category."},
       {"t":"button","label":"Run a Budget Checkup","url":"/tools/budget-checkup"},
       {"t":"text","text":"Living Budget. Built for Life."}]$j$::jsonb,
   '', (SELECT id FROM email_segments WHERE name = 'People with an account')),
  ('plugin-waitlist-1', 'campaign', 'WordPress plugin is ready', 'The Living Budget plugin for WordPress is ready', 'Download it, connect your site, and see your budget in WordPress.',
   $j$[{"t":"text","text":"Hi {first name},"},
       {"t":"text","text":"You asked us to tell you when the WordPress and WooCommerce plugin was ready. It is."},
       {"t":"list","ordered":true,"items":["Download the plugin and add it to your WordPress site.","In Living Budget, open your household or business, then WordPress, and make a site key.","Paste the key into the plugin. Your budget and its checkup show up in WordPress."]},
       {"t":"text","text":"On a WooCommerce store, it can also send your orders to Living Budget as store sales. No customer details are sent, and nothing is sent until you turn it on."},
       {"t":"button","label":"Get the plugin","url":"/wordpress"},
       {"t":"text","text":"The plugin is free. Pro is $99.00 per site per year."},
       {"t":"text","text":"Questions? Reply to this email."},
       {"t":"text","text":"Living Budget. Built for Life."}]$j$::jsonb,
   'You are getting this because you asked to hear when the WordPress plugin was ready.', (SELECT id FROM email_segments WHERE name = 'Plugin waitlist'));

UPDATE emails x SET status = 'sent', started_at = s.first, finished_at = s.last, sent_to = (SELECT g.name FROM email_segments g WHERE g.id = x.segment_id)
  FROM (SELECT campaign, min(claimed_at) AS first, max(claimed_at) AS last FROM campaign_sends GROUP BY campaign) s WHERE s.campaign = x.key;
