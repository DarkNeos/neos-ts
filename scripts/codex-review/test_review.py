"""Run with python3 -m unittest discover -s scripts/codex-review."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import publish
import review
import worker
from common import BOT, ReviewError, tag


SHA = "1" * 40


class ReviewTests(unittest.TestCase):
    def test_patch_line_numbers_and_replacement(self):
        file = {"filename": "range.js", "status": "modified", "additions": 2, "deletions": 1,
                "patch": "@@ -2,2 +2,2 @@\n same\n-old\n+new\n@@ -19,0 +20 @@\n+last"}
        _, lines = review.numbered(file)
        self.assertEqual(lines, {("RIGHT", 3), ("RIGHT", 20), ("LEFT", 3)})
        finding = {"path": "range.js", "line": 3, "side": "RIGHT", "comment": "Includes the endpoint.",
                   "replacement": "  return x <= max;"}
        [inline] = review.comments([finding], {"range.js": lines})
        self.assertIn("```suggestion\n  return x <= max;\n```", inline["body"])
        with self.assertRaises(ReviewError):
            review.comments([{**finding, "line": 2}], {"range.js": lines})
        with self.assertRaises(ReviewError):
            review.numbered({**file, "additions": 3})

    def test_lifecycle_and_redelivery(self):
        cfg = {"start_at": "2026-01-01", "auto_push": True}
        pr = {"number": 8, "created_at": "2026-01-02", "updated_at": "2026-01-03T00:00:00Z",
              "head": {"sha": SHA}, "draft": True}
        timeline = []
        def api(path, **kwargs):
            if path.startswith("pulls?"):
                return [pr]
            if path.startswith("issues/"):
                return timeline
            self.assertEqual(path, "collaborators/maintainer/permission")
            return {"permission": "write"}
        with tempfile.TemporaryDirectory() as tmp, patch.object(worker, "api", side_effect=api):
            db = worker.database(Path(tmp) / "db")
            worker.discover(db, cfg)
            self.assertEqual(db.execute("SELECT count(*) FROM jobs").fetchone()[0], 0)
            pr["draft"] = False
            timeline.append({"event": "ready_for_review", "id": 98, "created_at": "2026-01-03"})
            worker.discover(db, cfg)
            pr["head"] = {"sha": "2" * 40}
            timeline.extend([
                {"event": "commented", "id": 88, "created_at": "2026-01-04", "body": "/codex-review",
                 "author_association": "MEMBER", "user": {"login": "maintainer"}},
                {"event": "commented", "id": 89, "created_at": "2026-01-04", "body": "/codex-review",
                 "author_association": "NONE", "user": {"login": "outsider"}},
            ])
            worker.discover(db, cfg)
            pr["updated_at"] = "2026-01-05T00:00:00Z"
            worker.discover(db, cfg)
            jobs = [tuple(row) for row in db.execute("SELECT event,sha FROM jobs ORDER BY rowid")]
            self.assertEqual(jobs, [("ready-98", SHA), ("push-8-" + "2" * 40, "2" * 40),
                                    ("comment-88", "2" * 40)])

    def test_discovery_failure_and_isolated_worker_scope(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(worker, "log"), \
                patch.object(worker, "process") as process:
            db = worker.database(Path(tmp) / "db")
            for pr in (1, 2):
                db.execute("INSERT INTO jobs(event,pr,sha) VALUES(?,?,?)", (f"open-{pr}", pr, SHA))
            with patch.object(worker, "api", return_value=[{"number": 1}, {"number": 2}]), \
                    patch.object(worker, "discover_one", side_effect=[ReviewError("timeline"), None]) as one:
                worker.poll(db, {})
            self.assertEqual(one.call_count, 2)
            self.assertEqual([call.args[1]["pr"] for call in process.call_args_list], [1, 2])
            process.reset_mock()
            with patch.object(worker, "api", side_effect=ReviewError("unavailable")):
                worker.poll(db, {"only_pr": 2})
            self.assertEqual([call.args[1]["pr"] for call in process.call_args_list], [2])

    def test_in_flight_review_follows_head_and_base_until_published(self):
        pr = {"number": 8, "state": "open", "draft": False, "head": {"sha": "2" * 40},
              "base": {"sha": "a" * 40, "ref": "main"}}
        with tempfile.TemporaryDirectory() as tmp, patch.object(worker, "api", return_value=pr), \
                patch.object(worker, "review", return_value=[]) as cli, \
                patch.object(worker, "published_review", return_value=None), \
                patch.object(worker, "dispatch") as dispatch, patch.object(worker, "log"), \
                patch.object(worker, "acknowledged", return_value=False) as ack:
            db = worker.database(Path(tmp) / "db")
            db.execute("INSERT INTO jobs(event,pr,sha) VALUES('open-8',8,?)", (SHA,))
            def process():
                worker.process(db, db.execute("SELECT * FROM jobs").fetchone(), {})
            process()
            self.assertEqual(dispatch.call_args.args[1]["sha"], "2" * 40)
            old = dispatch.call_args.args[1]
            pr["base"] = {"sha": "b" * 40, "ref": "release"}
            with patch.object(publish, "api", return_value=pr) as api, \
                    patch.object(publish, "published_review", return_value=None), \
                    patch.object(publish, "acknowledged", return_value=False), \
                    patch.dict(os.environ, GITHUB_RUN_ID="123"):
                publish.publish(old)
                self.assertEqual(api.call_count, 1)
            process()
            self.assertEqual(dispatch.call_args.args[1]["base_ref"], "release")
            self.assertEqual(dispatch.call_args.args[1]["base_sha"], "b" * 40)
            pr["head"] = {"sha": "3" * 40}
            ack.return_value = True
            process()
            self.assertEqual(cli.call_count, 2)
            self.assertEqual(db.execute("SELECT done FROM jobs").fetchone()[0], 1)

    def test_publisher_reconciles_existing_review_after_status_failure(self):
        data = {"pr": 8, "sha": SHA, "base_sha": "a" * 40, "base_ref": "main", "event": "comment-20", "ok": True, "comments": []}
        submitted = []
        status = []
        def api(path, *, pages=False, body=None):
            if path == "pulls/8":
                return {"state": "open", "draft": False, "head": {"sha": SHA},
                        "base": {"ref": "main", "sha": "a" * 40}}
            if pages:
                return submitted
            if path == "pulls/8/reviews":
                self.assertEqual(body["event"], "COMMENT")
                self.assertIn(tag("comment-20"), body["body"])
                submitted.append(dict(body, user={"login": BOT}, html_url="review"))
                return submitted[-1]
            self.assertEqual(path, "statuses/" + SHA)
            status.append(body)
            if len(status) == 1:
                raise ReviewError("retry")
        with patch.object(publish, "published_review", side_effect=lambda *_: next(iter(submitted), None)), \
                patch.object(publish, "api", side_effect=api), patch.object(publish, "acknowledged",
                         return_value=False), patch.dict(os.environ, GITHUB_RUN_ID="123"):
            with self.assertRaises(ReviewError):
                publish.publish(data)
            publish.publish(data)
        self.assertEqual(len(submitted), 1)
        self.assertEqual(status[-1]["target_url"], "review")


if __name__ == "__main__":
    unittest.main()
