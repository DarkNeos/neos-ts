import assert from "node:assert/strict";
import { test } from "node:test";

import {
  deckShuffleOffset,
  deckShuffleProgress,
} from "../../src/ui/Duel/PlayMat/Card/springs/deckShuffle.ts";

for (const side of [1, -1]) {
  test(`deck packets cross without stopping on side ${side}`, () => {
    const at = (t: number, i: number) =>
      deckShuffleOffset(t, i, 300 * side, 120);
    const gap = (t: number) => side * (at(t, 0).x - at(t, 1).x);
    assert.ok(gap(0.3) > 100);
    assert.ok(gap(0.7) < -100);
    assert.ok(Math.abs(at(0.5, 0).y - at(0.5, 1).y) > 60);
    assert.ok(gap(0.49) > 8 && gap(0.51) < -8);
    for (const i of [0, 1]) {
      for (const t of [0, 0.001, 0.999, 1]) {
        const { x, y, rz } = at(t, i);
        assert.ok(Math.hypot(x, y, rz) < 0.01);
      }
      assert.ok(at(0.5, i).x * side < 0);
    }
  });
}

test("packets stay together until the closing motion", () => {
  for (const size of [2, 5, 40]) {
    for (let i = 0; i < size; i++) {
      const at = (t: number) => deckShuffleProgress(t, i, size);
      assert.equal(at(0), 0);
      assert.equal(at(0.5), 0.5);
      assert.equal(at(1), 1);
      if (i) assert.ok(at(0.85) < deckShuffleProgress(0.85, i - 1, size));
    }
  }
});
