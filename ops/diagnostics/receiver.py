"""WSGI collector. The reverse proxy enforces the aggregate request budget."""

import json
import re
from collections import Counter
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID
from time import monotonic, time

import psycopg2

ORIGINS = {"https://neos.moecube.com", "https://www.neos.moe"}
RELEASES = Path("/etc/neos-diagnostics/releases")
ROUTES = {"home", "lobby", "build", "waiting_room", "duel", "side", "other"}
ERROR_EVENTS = {"render_error", "route_error", "script_error", "unhandled_rejection",
                "connection_closed", "connection_error", "resource_error"}
EVENTS = ERROR_EVENTS | {"attempt", "room_joined", "game_started", "turn_changed",
                         "phase_changed", "status", "left", "game_ended"}
KINDS = {"ws_timeout", "ws_closed", "ws_error", "dispatch_error", "other",
         "TypeError", "ReferenceError", "RangeError", "SyntaxError", "Error"}
DATABASE_KINDS = {f"cdb_{source}_{field}" for source in ("release", "prerelease")
                  for field in ("length", "etag", "last_modified")}
PHASES = {"DRAW", "STANDBY", "MAIN1", "BATTLE_START", "BATTLE_STEP", "DAMAGE",
          "DAMAGE_GAL", "BATTLE", "MAIN2", "END"}
FIELDS = {"seq", "event", "route", "game_no", "turn", "phase", "error_kind"}


def unique_keys(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError
    return result


class UnknownRelease(ValueError):
    pass


def releases():
    known = set(RELEASES.read_text().splitlines())
    try:
        tracked = json.loads(Path("/var/lib/neos-diagnostic-releases/current.json").read_text())
    except FileNotFoundError:
        return known
    return known | {key for key, seen in tracked.items() if seen >= time() - 7 * 86400}


BEIJING = timezone(timedelta(hours=8))


def validate_uuid(value):
    if type(value) is not str or str(UUID(value)) != value or UUID(value).version != 4:
        raise ValueError
    return value


def validate_visit(raw, now):
    visit = json.loads(raw, object_pairs_hook=unique_keys)
    if type(visit) is not dict or set(visit) != {"day", "event_id", "visitor_id"}:
        raise ValueError
    day = visit["day"]
    # Accept a delivery in flight at midnight without moving it into the next day.
    if day not in (now.date().isoformat(), (now - timedelta(minutes=1)).date().isoformat()):
        raise ValueError
    return day, validate_uuid(visit["event_id"]), validate_uuid(visit["visitor_id"])


def validate(raw, releases):
    batch = json.loads(raw, object_pairs_hook=unique_keys)
    if type(batch) is not dict or set(batch) != {"case_id", "release", "events"}:
        raise ValueError
    case = validate_uuid(batch["case_id"])
    release = batch["release"]
    if type(release) is not str or not re.fullmatch(r"[a-zA-Z0-9.-]{1,80}", release):
        raise ValueError
    if release not in releases:
        raise UnknownRelease
    events = batch["events"]
    if type(events) is not list or not 1 <= len(events) <= 20:
        raise ValueError
    sequences = set()
    for item in events:
        if type(item) is not dict or set(item) - FIELDS:
            raise ValueError
        if item.get("event") not in EVENTS or item.get("route") not in ROUTES:
            raise ValueError
        for key in ("seq", "game_no", "turn"):
            if key == "seq" or key in item:
                value = item.get(key)
                if type(value) is not int or not 1 <= value <= 2147483647:
                    raise ValueError
        if item["seq"] in sequences:
            raise ValueError
        sequences.add(item["seq"])
        if "phase" in item and item["phase"] not in PHASES:
            raise ValueError
        if ("error_kind" in item) != (item["event"] in ERROR_EVENTS):
            raise ValueError
        if "error_kind" in item and item["error_kind"] not in KINDS:
            if item["event"] != "resource_error" or item["error_kind"] not in DATABASE_KINDS:
                raise ValueError
    return case, release, events


# Gunicorn uses synchronous workers. Keep only fixed status counters per worker.
outcomes = Counter()
next_summary = monotonic() + 60


def count_response(status):
    global next_summary
    outcomes[status.split(" ", 1)[0]] += 1
    now = monotonic()
    if now >= next_summary:
        print("diagnostics_http " + json.dumps(outcomes, sort_keys=True), flush=True)
        outcomes.clear()
        next_summary = now + 60


def application(env, start_response):
    origin = env.get("HTTP_ORIGIN")
    headers = [("Cache-Control", "no-store"), ("Vary", "Origin")]
    def reply(status):
        count_response(status)
        start_response(status, headers)
        return []
    path = env["PATH_INFO"]
    if path not in {"/v1/events", "/v1/visits"} or env.get("QUERY_STRING"):
        return reply("404 Not Found")
    if origin not in ORIGINS:
        return reply("403 Forbidden")
    headers.append(("Access-Control-Allow-Origin", origin))
    if env["REQUEST_METHOD"] == "OPTIONS":
        requested = env.get("HTTP_ACCESS_CONTROL_REQUEST_HEADERS", "").lower().split(",")
        if env.get("HTTP_ACCESS_CONTROL_REQUEST_METHOD") != "POST" or any(
                key.strip() not in {"", "content-type"} for key in requested):
            return reply("403 Forbidden")
        headers.extend([("Access-Control-Allow-Methods", "POST"),
                        ("Access-Control-Allow-Headers", "Content-Type")])
        return reply("204 No Content")
    if env["REQUEST_METHOD"] != "POST":
        return reply("405 Method Not Allowed")
    if env.get("CONTENT_TYPE", "").split(";")[0].lower() != "application/json":
        return reply("415 Unsupported Media Type")
    try:
        size = int(env.get("CONTENT_LENGTH") or "0")
        is_visit = path == "/v1/visits"
        if not 0 < size <= (256 if is_visit else 16384):
            return reply("413 Content Too Large")
        raw = env["wsgi.input"].read(size)
        if is_visit:
            visit = validate_visit(raw, datetime.now(BEIJING))
        else:
            case, release, events = validate(raw, releases())
        with closing(psycopg2.connect(dbname="neos_diagnostics", connect_timeout=2)) as db:
            with db, db.cursor() as cur:
                if is_visit:
                    cur.execute("SELECT collect_visit(%s, %s, %s)", visit)
                else:
                    cur.execute("SELECT collect_batch(%s, %s, %s::jsonb)",
                                (case, release, json.dumps(events)))
                    if not cur.fetchone()[0]:
                        return reply("429 Too Many Requests")
        return reply("204 No Content")
    except UnknownRelease:
        return reply("409 Conflict")
    except (ValueError, TypeError, RecursionError, UnicodeError):
        return reply("400 Bad Request")
    except (psycopg2.Error, OSError):
        return reply("503 Service Unavailable")
