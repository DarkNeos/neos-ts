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
    const packets = [0, 1, 2];
    const spread = packets.map((i) => at(0.5, i));
    assert.equal(new Set(spread.map((p) => p.x)).size, 3);
    assert.ok(spread[0].y * side < spread[1].y * side);
    for (const i of packets) {
      assert.deepEqual(at(0.35, i), at(0.35, i + 3));
      const next = (i + 1) % 3;
      const gap = (t: number) => at(t, i).x - at(t, next).x;
      assert.ok(gap(1 / 6) * gap(5 / 6) < 0);
      for (let frame = 0; frame <= 100; frame++) {
        const { x, y, rz } = at(frame / 100, i);
        assert.ok(Math.abs(x) <= 0.43 * 120);
        assert.ok(Math.abs(y) <= 0.33 * 120);
        assert.ok(Math.abs(rz) <= 7);
      }
      const a = at(0.49, i);
      const b = at(0.51, i);
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 2);
      for (const t of [0, 0.001, 0.999, 1]) {
        const { x, y, rz } = at(t, i);
        assert.ok(Math.hypot(x, y, rz) < 0.01);
      }
    }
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
