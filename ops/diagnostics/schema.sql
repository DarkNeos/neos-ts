-- Install in the dedicated database as its owner.
BEGIN;
REVOKE ALL ON DATABASE neos_diagnostics FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE neos_diagnostics TO neos_collector, neos_reader, neos_expiry;
GRANT USAGE ON SCHEMA public TO neos_collector, neos_reader, neos_expiry;
CREATE TABLE IF NOT EXISTS client_events (
    case_id uuid NOT NULL, seq integer NOT NULL, release text NOT NULL,
    event text NOT NULL, route text NOT NULL, game_no integer, turn integer,
    phase text, error_kind text, received_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (case_id, seq)
);
CREATE INDEX IF NOT EXISTS client_events_expiry ON client_events(received_at);
CREATE OR REPLACE VIEW recent_client_events WITH (security_barrier=true) AS
    SELECT * FROM client_events WHERE received_at >= statement_timestamp() - interval '7 days';
GRANT SELECT ON recent_client_events TO neos_reader;

CREATE OR REPLACE FUNCTION collect_batch(id uuid, build text, batch jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
    normal_count integer;
    error_count integer;
BEGIN
    -- Serialize competing deliveries for one case. Only new rows consume quota.
    PERFORM pg_advisory_xact_lock(hashtextextended(id::text, 0));
    WITH incoming AS (
        SELECT e.* FROM jsonb_to_recordset(batch) AS e(seq int, error_kind text)
        WHERE NOT EXISTS (SELECT 1 FROM client_events s WHERE s.case_id=id AND s.seq=e.seq)
    ), counted AS (
        SELECT error_kind FROM incoming UNION ALL
        SELECT error_kind FROM client_events
        WHERE case_id=id AND received_at > statement_timestamp() - interval '1 minute'
    )
    SELECT count(*) FILTER (WHERE error_kind IS NULL), count(*) FILTER (WHERE error_kind IS NOT NULL)
    INTO normal_count, error_count FROM counted;
    IF normal_count > 12 OR error_count > 5 THEN RETURN false; END IF;
    INSERT INTO client_events(case_id, seq, release, event, route, game_no, turn, phase, error_kind)
        SELECT id, e.seq, build, e.event, e.route, e.game_no, e.turn, e.phase, e.error_kind
        FROM jsonb_to_recordset(batch) AS e(seq int, event text, route text, game_no int,
                                           turn int, phase text, error_kind text)
        ON CONFLICT (case_id, seq) DO NOTHING;
    RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION collect_batch(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION collect_batch(uuid, text, jsonb) TO neos_collector;

-- Only daily totals are readable. The owner can see the shared transaction
-- ID on first inserts until the deduplication keys expire.
CREATE TABLE IF NOT EXISTS visit_events (
    event_id uuid PRIMARY KEY, day date NOT NULL
);
CREATE TABLE IF NOT EXISTS visit_visitors (
    day date NOT NULL, visitor_id uuid NOT NULL, PRIMARY KEY (day, visitor_id)
);
CREATE TABLE IF NOT EXISTS daily_visits (
    day date PRIMARY KEY, pv bigint NOT NULL, uv bigint NOT NULL
);
GRANT SELECT ON daily_visits TO neos_reader;

CREATE OR REPLACE FUNCTION collect_visit(visit_day date, event_key uuid, visitor_key uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
    INSERT INTO visit_events(event_id, day) VALUES (event_key, visit_day)
        ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN; END IF;

    INSERT INTO visit_visitors(day, visitor_id) VALUES (visit_day, visitor_key)
        ON CONFLICT DO NOTHING;
    INSERT INTO daily_visits(day, pv, uv) VALUES (visit_day, 1, FOUND::int)
        ON CONFLICT (day) DO UPDATE SET pv = daily_visits.pv + 1,
                                        uv = daily_visits.uv + EXCLUDED.uv;
END;
$$;
REVOKE ALL ON FUNCTION collect_visit(date, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION collect_visit(date, uuid, uuid) TO neos_collector;

CREATE OR REPLACE FUNCTION expire_events() RETURNS void LANGUAGE sql SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp AS $$
    DELETE FROM visit_events
        WHERE day < ((statement_timestamp() AT TIME ZONE 'Asia/Shanghai') - interval '1 minute')::date;
    DELETE FROM visit_visitors
        WHERE day < ((statement_timestamp() AT TIME ZONE 'Asia/Shanghai') - interval '1 minute')::date;
    DELETE FROM client_events WHERE received_at < statement_timestamp() - interval '7 days';
$$;
REVOKE ALL ON FUNCTION expire_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION expire_events() TO neos_expiry;
COMMIT;
