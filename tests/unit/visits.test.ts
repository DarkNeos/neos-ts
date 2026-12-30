import assert from "node:assert/strict";
import { version } from "uuid";
import test from "node:test";

import { beijingDay, visitorForDay } from "../../src/infra/visits.ts";

test("the visitor changes at midnight in Beijing, independent of local time", () => {
  const before = beijingDay(Date.parse("2026-12-31T15:59:59.999Z"));
  const after = beijingDay(Date.parse("2026-12-31T16:00:00.000Z"));
  assert.equal(before, "2026-12-31");
  assert.equal(after, "2027-01-01");
  const visitor = visitorForDay(before);
  assert.equal(version(visitor.id), 4);
  assert.deepEqual(visitorForDay(before, visitor), visitor);
  assert.notEqual(visitorForDay(after, visitor).id, visitor.id);
});

test("damaged storage cannot insert arbitrary text into visit reports", () => {
  const day = "2026-12-30";
  for (const id of ["private text", "00000000-0000-0000-0000-000000000000"]) {
    assert.equal(version(visitorForDay(day, { day, id }).id), 4);
  }
});
