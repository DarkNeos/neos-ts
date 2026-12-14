import assert from "node:assert/strict";
import { test } from "node:test";

import { validCounterPayment } from "../../src/stores/counterPayment.ts";

test("counter payment covers every protocol slot and respects each supply and the exact total", () => {
  const request = { min: 2, options: [{ max: 1 }, { max: 3 }] };
  for (const counts of [
    [1, 1],
    [0, 2],
  ])
    assert.equal(validCounterPayment(counts, request), true);
  for (const counts of [
    [2, 0],
    [-1, 3],
    [0.5, 1.5],
    [1],
    [1, 0],
    [1, 2],
    [1, 1, 0],
  ])
    assert.equal(validCounterPayment(counts, request), false);
});
