import assert from "node:assert/strict";
import { test } from "node:test";

import { handShufflePath } from "../../src/ui/Duel/PlayMat/Card/springs/handShuffle.ts";

for (const side of [1, -1]) {
  test(`hand shuffle gathers toward the field and crosses two packets on side ${side}`, () => {
    const rest = { height: 130, y: 390 * side };
    const even = handShufflePath(rest, 0);
    const odd = handShufflePath(rest, 1);
    assert.deepEqual(even.gather, odd.gather);
    assert.equal(even.gather.x, 0);
    assert.equal(even.gather.ry, 180);
    assert.ok(even.gather.y * side < Math.abs(rest.y));
    assert.ok(even.split.x - odd.split.x > 0.8 * rest.height);
    assert.ok(even.cross.x < odd.cross.x);
    assert.deepEqual(handShufflePath(rest, 12), even);
    for (const point of [...Object.values(even), ...Object.values(odd)]) {
      assert.ok(point.y * side > 0);
      assert.ok(Math.abs(point.rz - (side === 1 ? 0 : 180)) < 15);
    }
  });
}
