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

    def test_publisher_reconciles_existing_review_after_status_failure(self):
        data = {"pr": 8, "sha": SHA, "event": "comment-20", "ok": True, "comments": []}
        submitted = []
        status = []
        def api(path, *, pages=False, body=None):
            if path == "pulls/8":
                return {"state": "open", "draft": False, "head": {"sha": SHA}}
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
        with patch.object(publish, "api", side_effect=api), patch.object(publish, "acknowledged",
                         return_value=False), patch.dict(os.environ, GITHUB_RUN_ID="123"):
            with self.assertRaises(ReviewError):
                publish.publish(data)
            publish.publish(data)
        self.assertEqual(len(submitted), 1)
        self.assertEqual(status[-1]["target_url"], "review")


if __name__ == "__main__":
    unittest.main()
