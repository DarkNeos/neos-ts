import assert from "node:assert/strict";
import test from "node:test";

import {
  dismissDirection,
  isReadingGesture,
} from "../../src/ui/BuildDeck/CardDetail/swipe.ts";

test("left works at any scroll position, down only from the top", () => {
  for (const atTop of [true, false]) {
    assert.equal(dismissDirection(-48, 5, atTop), "left");
    assert.equal(dismissDirection(5, 48, atTop), atTop ? "down" : undefined);
    for (const [dx, dy] of [
      [-47, 0],
      [0, 47],
      [70, 0],
      [-60, 45],
      [-45, 60],
      [-4, -90],
    ]) {
      assert.equal(dismissDirection(dx, dy, atTop), undefined);
    }
  }
});

test("reading cancels dismissal after jitter, including a scroll back to the top", () => {
  assert.equal(isReadingGesture(-3, 5, false), false);
  assert.equal(isReadingGesture(-8, 15, true), false);
  assert.equal(isReadingGesture(-8, 15, false), true);
  assert.equal(isReadingGesture(-4, -16, true), true);
  assert.equal(isReadingGesture(-50, -14, false), false);
});
