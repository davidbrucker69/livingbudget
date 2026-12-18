-- 0009 SIGNUP INTERESTS: who asked to hear about a product that is not built yet.
--
-- The landing page links "Tell me when it is ready" for the WordPress plugin and for licensing
-- to /signup?interest=plugin|licensing. The interest is kept against the login, once per kind,
-- so we can tell those people when it launches. No free text is kept.
-- Numbered 0009 because the assistant connector branch takes 0008.

CREATE TABLE signup_interests (
  user_id uuid NOT NULL REFERENCES users (id),
  interest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, interest),
  CONSTRAINT signup_interests_kind CHECK (interest IN ('plugin', 'licensing'))
);
-- No grant and no policy: only the definer below writes it.
ALTER TABLE signup_interests ENABLE ROW LEVEL SECURITY;

-- Record one interest for a login. An unknown kind is ignored; a repeat is kept once.
CREATE FUNCTION lb_signup_interest(p_user uuid, p_interest text)
  RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_interest NOT IN ('plugin', 'licensing') THEN
    RETURN;
  END IF;
  INSERT INTO signup_interests (user_id, interest) VALUES (p_user, p_interest)
    ON CONFLICT DO NOTHING;
END
$$;
REVOKE ALL ON FUNCTION lb_signup_interest(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_signup_interest(uuid, text) TO lb_app;
