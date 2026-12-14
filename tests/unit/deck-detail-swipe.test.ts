import assert from "node:assert/strict";
import test from "node:test";

import {
  isDismissGesture,
  isReadingGesture,
} from "../../src/ui/BuildDeck/CardDetail/swipe.ts";

test("a deliberate left swipe dismisses the portrait card", () => {
  assert.equal(isDismissGesture(-48, 5), true);
  for (const [dx, dy] of [
    [-47, 0],
    [70, 0],
    [-60, 45],
    [-4, -90],
  ]) {
    assert.equal(isDismissGesture(dx, dy), false);
  }
});

test("reading in either direction suppresses dismissal after initial jitter", () => {
  assert.equal(isReadingGesture(-3, 5), false);
  assert.equal(isReadingGesture(-8, 15), true);
  assert.equal(isReadingGesture(-4, -16), true);
  assert.equal(isReadingGesture(-50, -14), false);
});
