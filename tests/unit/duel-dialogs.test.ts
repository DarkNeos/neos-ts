import assert from "node:assert/strict";
import { test } from "node:test";

import {
  registerDuelDialogReset,
  resetDuelDialogs,
} from "../../src/stores/duelDialogs.ts";

test("result receipt retires prompts without interrupting presentation", (t) => {
  const resets: string[] = [];
  for (const [name, preserve] of [
    ["prompt", false],
    ["attack", "presentation"],
    ["result", true],
  ] as const) {
    const remove = registerDuelDialogReset(() => resets.push(name), preserve);
    t.after(() => {
      remove();
    });
  }
  resetDuelDialogs("result");
  assert.deepEqual(resets.splice(0), ["prompt"]);
  resetDuelDialogs(true);
  assert.deepEqual(resets.splice(0), ["prompt", "attack"]);
  resetDuelDialogs();
  assert.deepEqual(resets, ["prompt", "attack", "result"]);
});
