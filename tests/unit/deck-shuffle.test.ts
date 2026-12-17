import assert from "node:assert/strict";
import { test } from "node:test";

import {
  deckShuffleX,
  deckShuffleProgress,
} from "../../src/ui/Duel/PlayMat/Card/springs/deckShuffle.ts";

for (const side of [1, -1]) {
  test(`deck packets cross without stopping on side ${side}`, () => {
    const at = (t: number, i: number) => deckShuffleX(t, i, 300 * side, 120);
    for (const i of [0, 1, 2]) {
      for (let frame = 0; frame <= 100; frame++) {
        const t = frame / 100;
        assert.equal(at(t, i), at(t, i + 3));
        assert.ok(Math.abs(at(t, i)) < 0.33 * 120);
      }
      for (const t of [0, 0.001, 0.999, 1])
        assert.ok(Math.abs(at(t, i)) < 0.01);
    }
    for (const t of [0.3, 0.7]) {
      const points = [0, 1, 2].map((i) => at(t, i)).sort((a, b) => a - b);
      assert.ok(points[1] - points[0] > 25 && points[2] - points[1] > 25);
    }
    assert.ok(at(0.49, 0) * side > 3 && at(0.51, 0) * side < -3);
    assert.ok(at(0.49, 1) * side < -3 && at(0.51, 1) * side > 3);
    assert.ok(at(0.5, 2) * side < -20);
  });
}

test("packets stay together until the closing motion", () => {
  for (const size of [2, 3, 5, 40]) {
    for (let i = 0; i < size; i++) {
      const at = (t: number) => deckShuffleProgress(t, i, size);
      assert.equal(at(0), 0);
      assert.equal(at(0.5), 0.5);
      assert.equal(at(1), 1);
      if (i) assert.ok(at(0.85) < deckShuffleProgress(0.85, i - 1, size));
    }
  }
});
