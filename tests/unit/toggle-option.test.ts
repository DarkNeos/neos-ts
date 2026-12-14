import assert from "node:assert/strict";
import { test } from "node:test";

import { toggleOption } from "../../src/ui/Duel/Message/OptionModal/toggleOption.ts";

test("a single option can be replaced or toggled off, including response zero", () => {
  const first = toggleOption([], 0, 1);
  const second = toggleOption(first, 17, 1);
  assert.deepEqual(first, [0]);
  assert.deepEqual(second, [17]);
  assert.deepEqual(toggleOption(second, 17, 1), []);
});

test("independent option bits preserve the others when removed", () => {
  const selected = toggleOption([8], 1, 2);
  assert.deepEqual(selected, [8, 1]);
  assert.deepEqual(toggleOption(selected, 8, 2), [1]);
});
