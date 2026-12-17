import assert from "node:assert/strict";
import { test } from "node:test";

import { setShufflePath } from "../../src/ui/Duel/PlayMat/Card/springs/setShuffle.ts";

for (const side of [1, -1]) {
  test(`set cards gather between their slots and cross face down on side ${side}`, () => {
    const slots = [0, 260].map((x) => ({ x: x * side, y: 255 * side }));
    const rest = { height: 110, rz: side === 1 ? 0 : 180 };
    const [a, b] = slots.map((_, index) =>
      setShufflePath({ slots, index }, rest),
    );
    assert.equal((a.gather.x + b.gather.x) / 2, 130 * side);
    assert.ok(Math.abs(a.gather.x - b.gather.x) < 10);
    assert.ok(a.split.x - b.split.x > rest.height);
    assert.ok(b.cross.x - a.cross.x > rest.height);
    assert.ok(a.cross.z > b.cross.z);
    assert.deepEqual(a.square, a.gather);
    for (const frame of [...Object.values(a), ...Object.values(b)]) {
      assert.ok(Math.abs(frame.y - slots[0].y) < rest.height / 4);
      assert.ok(Math.abs(frame.rz - rest.rz) < 15);
    }
  });
}

test("five defenders remain layered in two packets near their row", () => {
  const slots = [-260, -130, 0, 130, 260].map((x) => ({ x, y: 130 }));
  const paths = slots.map((_, index) =>
    setShufflePath({ slots, index }, { height: 120, rz: -90 }),
  );
  assert.equal(new Set(paths.map((path) => path.gather.z)).size, 5);
  for (const { split, cross } of paths) {
    assert.ok(split.x * cross.x < 0);
    assert.ok(Math.abs(cross.rz + 90) <= 18);
    assert.ok(Math.abs(cross.y - 130) < 30);
  }
});
