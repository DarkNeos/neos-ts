import assert from "node:assert/strict";
import test from "node:test";

import { fitViewport, needsDuelRail } from "../../src/hook/viewportScale.ts";

test("short touch duels fit the visible height even below the usual scale floor", () => {
  assert.deepEqual(fitViewport(790, 240, 1000, 920, 0.3, true), {
    rail: 158,
    scale: 0.25,
  });
});

test("side panels only use space outside the fitted board", () => {
  assert.deepEqual(fitViewport(1000, 720, 1000, 920, 0.3, true), {
    rail: 125,
    scale: 0.75,
  });
});

test("the rail requires both a crowded footer and enough room beside the board", () => {
  assert.equal(needsDuelRail(1440, 900, 752, 1000), false);
  assert.equal(needsDuelRail(844, 330, 194, 1000), true);
  assert.equal(needsDuelRail(500, 240, 105, 1000), true);
  assert.equal(needsDuelRail(500, 400, 265, 1000), false);
  assert.equal(needsDuelRail(390, 844, 400, 1000), false);
});

test("the lobby and desktop keep their original scale limits", () => {
  assert.deepEqual(fitViewport(800, 500, 1000, 620, 0.3, false), {
    rail: 0,
    scale: 0.8,
  });
  assert.deepEqual(fitViewport(1600, 1000, 1000, 920, 0.3, false), {
    rail: 0,
    scale: 1,
  });
});
