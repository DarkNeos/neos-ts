import assert from "node:assert/strict";
import test from "node:test";

import { playerTimer } from "../../src/ui/Duel/PlayMat/LifeBar/playerTimer.ts";

test("a room limit cannot substitute for a player's missing reading", () => {
  assert.equal(playerTimer(-1, 180), null);
  assert.equal(playerTimer(60, 0), null);
  assert.equal(playerTimer(0, 0), null);
});

test("a known timer keeps its value down to the last second", () => {
  assert.deepEqual(playerTimer(65, 130), { text: "01:05", width: "50%" });
  assert.deepEqual(playerTimer(0, 130), { text: "00:00", width: "0%" });
});
