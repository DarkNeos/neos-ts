import assert from "node:assert/strict";
import { test } from "node:test";

import { deckShufflePath } from "../../src/ui/Duel/PlayMat/Card/springs/deckShuffle.ts";

for (const side of [1, -1]) {
  test(`deck packets cross inward and close bottom first on side ${side}`, () => {
    const rest = {
      x: 400 * side,
      y: 300 * side,
      rz: side > 0 ? -10 : 170,
      height: 120,
    };
    for (const size of [2, 5, 40]) {
      const paths = Array.from({ length: size }, (_, i) =>
        deckShufflePath(rest, i, size),
      );
      const [a, b] = paths;
      assert.ok((a.split.x - b.split.x) * side > rest.height * 0.8);
      assert.equal(a.pass.x, b.pass.x);
      assert.ok(Math.abs(a.pass.y - b.pass.y) > rest.height * 0.6);
      assert.ok((a.cross.x - b.cross.x) * side < 0);
      assert.ok(Math.abs(a.pass.x) < Math.abs(rest.x));
      for (const [i, path] of paths.entries()) {
        assert.deepEqual(path.split, paths[i % 2].split);
        assert.ok(path.delay >= 0 && path.delay < 1);
        if (i) assert.ok(path.delay > paths[i - 1].delay);
      }
    }
  });
}
