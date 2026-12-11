"""Run one poll under launchd. Configuration and SQLite state belong to the trusted host."""
import datetime
import fcntl
import json
import os
import socket
import sqlite3
import sys
import time
from pathlib import Path

from common import NAMESPACE, ReviewError, acknowledged, api, checked_identity, current_diff, encode, published_review, run
from review import review


def log(kind, **fields):
    print(json.dumps(dict(at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                          host=socket.gethostname(), kind=kind, **fields)), flush=True)


def database(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS observed(pr INTEGER PRIMARY KEY, sha TEXT, updated TEXT, draft INTEGER);
        CREATE TABLE IF NOT EXISTS jobs(event TEXT PRIMARY KEY, pr INTEGER, sha TEXT, payload TEXT,
                                        sent REAL DEFAULT 0, done INTEGER DEFAULT 0);
    """)
    return db


def triggers(pr, timeline, prior, cfg):
    number = pr["number"]
    automatic = []
    manual = []
    for event in timeline:
        if (event.get("created_at") or "") < cfg["start_at"]:
            continue
        kind = event.get("event")
        if kind == "ready_for_review":
            automatic.append(f"ready-{event['id']}")
        if kind == "commented" and (event.get("body") or "").strip() == "/codex-review":
            if event.get("author_association") in {"OWNER", "MEMBER", "COLLABORATOR"}:
                manual.append((f"comment-{event['id']}", event["user"]["login"]))
    if not automatic and pr["created_at"] >= cfg["start_at"] and (not prior or prior["draft"]):
        automatic.append(f"open-{number}")
    return automatic, manual


def discover_one(db, cfg, pr):
    number, sha = pr["number"], pr["head"]["sha"]
    prior = db.execute("SELECT * FROM observed WHERE pr=?", (number,)).fetchone()
    if prior and (prior["sha"], prior["updated"], prior["draft"]) == (sha, pr["updated_at"], pr["draft"]):
        # GitHub timestamps have second precision. Rescan recent updates.
        updated = datetime.datetime.fromisoformat(pr["updated_at"].replace("Z", "+00:00"))
        if time.time() - updated.timestamp() > 120:
            return
    with db:
        if not pr["draft"]:
            timeline = api(f"issues/{number}/timeline?per_page=100", pages=True)
            automatic, manual = triggers(pr, timeline, prior, cfg)
            new_auto = False
            for event in automatic:
                cursor = db.execute("INSERT OR IGNORE INTO jobs(event, pr, sha) VALUES(?,?,?)",
                                    (event, number, sha))
                new_auto |= bool(cursor.rowcount)
            if prior and not prior["draft"] and prior["sha"] != sha and cfg.get("auto_push") and not new_auto:
                db.execute("INSERT OR IGNORE INTO jobs(event,pr,sha) VALUES(?,?,?)",
                           (f"push-{number}-{sha}", number, sha))
            for event, actor in manual:
                if db.execute("SELECT 1 FROM jobs WHERE event=?", (event,)).fetchone():
                    continue
                permission = api(f"collaborators/{actor}/permission")["permission"]
                if permission in {"admin", "maintain", "write"}:
                    db.execute("INSERT INTO jobs(event,pr,sha) VALUES(?,?,?)", (event, number, sha))
        db.execute("INSERT OR REPLACE INTO observed VALUES(?,?,?,?)",
                   (number, sha, pr["updated_at"], pr["draft"]))


def discover(db, cfg):
    for pr in api("pulls?state=open&per_page=100", pages=True):
        if cfg.get("only_pr") and cfg["only_pr"] != pr["number"]:
            continue
        try:
            discover_one(db, cfg, pr)
        except (ReviewError, ValueError, KeyError):
            log("discovery-retry", pr=pr["number"])


def dispatch(cfg, payload):
    message = encode(payload)
    signature = run(["ssh-keygen", "-Y", "sign", "-f", cfg["signing_key"], "-n", NAMESPACE],
                    data=message).decode()
    api(f"actions/workflows/{cfg['workflow']}/dispatches",
        body={"ref": cfg["ref"], "inputs": {"result": message.decode(), "signature": signature,
                                           "pr": str(payload["pr"])}})


def process(db, job, cfg):
    key, number, sha = job["event"], job["pr"], job["sha"]

    def record(kind, **fields):
        log(kind, pr=number, sha=sha, event=key, **fields)

    def deliver(result, sent):
        if time.time() - sent > 180:
            dispatch(cfg, result)
            db.execute("UPDATE jobs SET sent=? WHERE event=?", (time.time(), key))
            record("dispatched", ok=result["ok"])

    payload = json.loads(job["payload"]) if job["payload"] else None
    if payload:
        receipt = published_review(number, key) if payload["ok"] else None
        receipt_sha = receipt["commit_id"] if receipt else payload["sha"]
        if acknowledged(dict(payload, sha=receipt_sha)):
            db.execute("UPDATE jobs SET done=1 WHERE event=?", (key,))
            record("acknowledged")
            return
        if receipt:
            # A review is visible already. Retry only its missing status, even after a push.
            deliver(payload, job["sent"])
            return
    pr = api(f"pulls/{number}")
    if pr["state"] != "open" or pr["draft"]:
        db.execute("UPDATE jobs SET done=1 WHERE event=?", (key,))
        record("superseded")
        return
    if sha != pr["head"]["sha"] and key.startswith("push-"):
        # Discovery enqueues the new head independently for opt-in push reviews.
        db.execute("UPDATE jobs SET done=1 WHERE event=?", (key,))
        record("superseded")
        return
    sent = job["sent"]
    if payload is None or not current_diff(pr, payload):
        sha = pr["head"]["sha"]
        payload = {"pr": number, "sha": sha, "base_sha": pr["base"]["sha"],
                   "base_ref": pr["base"]["ref"], "event": key, "ok": False, "comments": []}
        checked_identity(payload)
        try:
            payload["comments"] = review(cfg, pr, sha, record)
            payload["ok"] = True
        except (ReviewError, ValueError, KeyError, TypeError, OSError) as exc:
            record("review-failed", reason=str(exc) if isinstance(exc, ReviewError) else "Invalid CLI response")
        db.execute("UPDATE jobs SET sha=?,payload=?,sent=0 WHERE event=?", (sha, encode(payload), key))
        db.commit()
        sent = 0
    deliver(payload, sent)


def poll(db, cfg):
    try:
        discover(db, cfg)
    except (ReviewError, ValueError, KeyError):
        log("discovery-retry")
    only_pr = cfg.get("only_pr")
    jobs = db.execute("SELECT * FROM jobs WHERE done=0 AND (? IS NULL OR pr=?) ORDER BY rowid",
                      (only_pr, only_pr)).fetchall()
    for job in jobs:
        try:
            with db:
                process(db, job, cfg)
        except (ReviewError, ValueError, KeyError):
            log("delivery-retry", event=job["event"])


def main():
    os.umask(0o077)
    folder = Path(sys.argv[1]).resolve().parent
    cfg = json.loads(Path(sys.argv[1]).read_text())
    with (folder / "worker.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        db = database(folder / "worker.sqlite3")
        poll(db, cfg)


if __name__ == "__main__":
    try:
        main()
    except (ReviewError, OSError, ValueError, KeyError, sqlite3.Error):
        log("poll-failed")
        sys.exit(1)
