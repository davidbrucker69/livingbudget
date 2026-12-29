-- 0033 RATE LIMIT: shared request counters for every server process.
--
-- The earlier in-memory limiter lived in one process and reset on deploy. These tables
-- keep a sliding window of hits, keyed by a bucket name and a SHA-256 of the caller
-- (account id, internet address, connection id, or email). The app role cannot read the
-- tables; only the definer below writes them. Hits older than a day are dropped.
--
-- Defaults chosen here (not in the spec) are applied by the callers: a normal person
-- never reaches them. A refused try is not counted, so the wait ends when the window
-- after the tries that caused it has passed. Five refusals of the same key in 15 minutes
-- is a burst; the caller is told to alert, at most once an hour per key.

CREATE TABLE rate_limit_hits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket text NOT NULL,
  key_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX rate_limit_hits_key ON rate_limit_hits (bucket, key_hash, created_at);
CREATE INDEX rate_limit_hits_created ON rate_limit_hits (created_at);

CREATE TABLE rate_limit_refusals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bucket text NOT NULL,
  key_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX rate_limit_refusals_key ON rate_limit_refusals (bucket, key_hash, created_at);
CREATE INDEX rate_limit_refusals_created ON rate_limit_refusals (created_at);

CREATE TABLE rate_limit_alerts (
  bucket text NOT NULL,
  key_hash text NOT NULL,
  alerted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (bucket, key_hash)
);

-- No grant and no policy: only the definer below touches these.
ALTER TABLE rate_limit_hits ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_refusals ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_alerts ENABLE ROW LEVEL SECURITY;

-- Count a hit and say whether the call may go ahead. Also says when this key has been
-- refused enough times to be a burst, and whether this process should send the alert.
CREATE FUNCTION lb_rate_limit_take(p_bucket text, p_key text, p_limit integer, p_window_seconds integer)
  RETURNS TABLE (allowed boolean, burst boolean, alert boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_bucket text := btrim(p_bucket);
  v_key text := lb_sign_in_key(NULLIF(btrim(p_key), ''));
  v_since timestamptz;
  v_n integer;
  v_refusals integer;
  v_alert boolean := false;
BEGIN
  IF v_bucket IS NULL OR v_bucket !~ '^[a-z][a-z0-9_]{0,39}$' THEN
    RAISE EXCEPTION 'bad rate limit bucket';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10000 THEN
    RAISE EXCEPTION 'bad rate limit';
  END IF;
  IF p_window_seconds IS NULL OR p_window_seconds < 1 OR p_window_seconds > 86400 THEN
    RAISE EXCEPTION 'bad rate limit window';
  END IF;
  IF v_key IS NULL THEN
    v_key := lb_sign_in_key('unknown');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('rate:' || v_bucket || ':' || v_key, 0));
  DELETE FROM rate_limit_hits h WHERE h.created_at < clock_timestamp() - interval '1 day';
  DELETE FROM rate_limit_refusals r WHERE r.created_at < clock_timestamp() - interval '1 day';
  DELETE FROM rate_limit_alerts a WHERE a.alerted_at < clock_timestamp() - interval '1 day';

  v_since := clock_timestamp() - make_interval(secs => p_window_seconds);
  SELECT count(*)::int INTO v_n FROM rate_limit_hits h
    WHERE h.bucket = v_bucket AND h.key_hash = v_key AND h.created_at > v_since;

  IF v_n >= p_limit THEN
    INSERT INTO rate_limit_refusals (bucket, key_hash) VALUES (v_bucket, v_key);
    SELECT count(*)::int INTO v_refusals FROM rate_limit_refusals r
      WHERE r.bucket = v_bucket AND r.key_hash = v_key AND r.created_at > clock_timestamp() - interval '15 minutes';
    IF v_refusals >= 5 THEN
      INSERT INTO rate_limit_alerts (bucket, key_hash, alerted_at) VALUES (v_bucket, v_key, clock_timestamp())
        ON CONFLICT (bucket, key_hash) DO UPDATE
          SET alerted_at = EXCLUDED.alerted_at
          WHERE rate_limit_alerts.alerted_at < clock_timestamp() - interval '1 hour'
        RETURNING true INTO v_alert;
      allowed := false;
      burst := true;
      alert := COALESCE(v_alert, false);
      RETURN NEXT;
      RETURN;
    END IF;
    allowed := false;
    burst := false;
    alert := false;
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO rate_limit_hits (bucket, key_hash) VALUES (v_bucket, v_key);
  allowed := true;
  burst := false;
  alert := false;
  RETURN NEXT;
END
$$;

REVOKE ALL ON FUNCTION lb_rate_limit_take(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lb_rate_limit_take(text, text, integer, integer) TO lb_app;
