import json
import unittest
from uuid import uuid4

from receiver import UnknownRelease, validate


class ValidationTests(unittest.TestCase):
    def setUp(self):
        self.event = {"seq": 1, "event": "render_error", "error_kind": "TypeError", "route": "lobby"}
        self.batch = {"case_id": str(uuid4()), "release": "test-build", "events": [self.event]}

    def parse(self):
        return validate(json.dumps(self.batch), {"test-build"})

    def test_accepts_registered_batch(self):
        self.assertEqual(self.parse()[2], [self.event])

    def test_database_mismatches_only_apply_to_resource_errors(self):
        for source in ("release", "prerelease"):
            for field in ("length", "etag", "last_modified"):
                self.event.update(event="resource_error", error_kind=f"cdb_{source}_{field}")
                self.assertEqual(self.parse()[2], [self.event])
                self.event["event"] = "script_error"
                with self.assertRaises(ValueError):
                    self.parse()
        self.event.update(event="resource_error", error_kind="cdb_release_arbitrary")
        with self.assertRaises(ValueError):
            self.parse()

    def test_rejects_unregistered_release(self):
        self.batch["release"] = "unknown"
        with self.assertRaises(UnknownRelease):
            self.parse()

    def test_rejects_non_event_fields_and_types(self):
        for field, value in (("message", "free text"), ("seq", True), ("route", "/path"),
                             ("phase", "invalid"), ("error_kind", None), ("turn", -1)):
            with self.subTest(field=field), self.assertRaises((ValueError, TypeError)):
                self.batch["events"] = [dict(self.event, **{field: value})]
                self.parse()

    def test_rejects_oversize_and_duplicate_sequences(self):
        for events in ([dict(self.event, seq=i+1) for i in range(21)], [self.event] * 2, []):
            with self.assertRaises(ValueError):
                self.batch["events"] = events
                self.parse()


if __name__ == "__main__":
    unittest.main()
