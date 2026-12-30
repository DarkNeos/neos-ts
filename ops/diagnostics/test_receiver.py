import json
import unittest
from datetime import datetime, timedelta
from uuid import uuid4

from receiver import BEIJING, UnknownRelease, validate, validate_visit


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


class VisitTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2027, 1, 1, 0, 0, 59, tzinfo=BEIJING)
        self.visit = {"day": "2027-01-01", "event_id": str(uuid4()), "visitor_id": str(uuid4())}

    def test_beijing_rollover(self):
        self.assertEqual(validate_visit(json.dumps(self.visit), self.now), tuple(self.visit.values()))
        self.visit["day"] = "2026-12-31"
        self.assertEqual(validate_visit(json.dumps(self.visit), self.now)[0], "2026-12-31")
        with self.assertRaises(ValueError):
            validate_visit(json.dumps(self.visit), self.now + timedelta(seconds=1))

    def test_only_accepts_the_three_typed_fields(self):
        for key, value in (("url", "/"), ("case_id", str(uuid4())), ("day", "2027-01-02"),
                           ("day", "20270101"), ("visitor_id", "user"), ("visitor_id", None),
                           ("event_id", "AD1DFE9B-84DF-4F17-983A-78347F189C88"), ("event_id", 123),
                           ("event_id", "00000000-0000-0000-0000-000000000000")):
            with self.subTest(key=key), self.assertRaises(ValueError):
                validate_visit(json.dumps(dict(self.visit, **{key: value})), self.now)
        for raw in ("[]", "{}", '{"day":"2027-01-01",' + json.dumps(self.visit)[1:]):
            with self.assertRaises(ValueError):
                validate_visit(raw, self.now)


if __name__ == "__main__":
    unittest.main()
