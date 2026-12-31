import assert from "node:assert/strict";
import test from "node:test";
import { version } from "uuid";

import { beijingDay, updateVisitors } from "../../src/infra/visits.ts";

const midnight = Date.parse("2026-12-31T16:00:00Z");
const yesterday = beijingDay(midnight - 1);
const today = beijingDay(midnight);

test("the visitor changes at midnight in Beijing, independent of local time", () => {
  assert.equal(yesterday, "2026-12-31");
  assert.equal(today, "2027-01-01");
  const before = updateVisitors(yesterday, midnight - 1);
  assert.equal(version(before[yesterday]), 4);
  assert.deepEqual(updateVisitors(yesterday, midnight - 1, before), before);
  const after = updateVisitors(today, midnight, before);
  assert.notEqual(after[today], before[yesterday]);
});

test("an IndexedDB read finishing across midnight preserves both tabs' identities", () => {
  const initial = updateVisitors(yesterday, midnight - 1);
  const newer = updateVisitors(today, midnight, initial);
  const late = updateVisitors(yesterday, midnight + 1, newer);
  assert.equal(late[yesterday], initial[yesterday]);
  assert.equal(late[today], newer[today]);
  const first = updateVisitors(yesterday, midnight);
  assert.equal(version(first[yesterday]), 4);
  assert.deepEqual(updateVisitors(today, midnight + 60_000, late), {
    [today]: newer[today],
  });
  assert.throws(() => updateVisitors(yesterday, midnight + 60_000, late));
});

test("only canonical v4 IDs reach the receiver, including after storage damage", () => {
  const id = "AD1DFE9B-84DF-4F17-983A-78347F189C88";
  assert.equal(
    updateVisitors(today, midnight, { [today]: id })[today],
    id.toLowerCase(),
  );
  for (const invalid of [
    "private text",
    "00000000-0000-0000-0000-000000000000",
  ]) {
    assert.equal(
      version(updateVisitors(today, midnight, { [today]: invalid })[today]),
      4,
    );
  }
});
