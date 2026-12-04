import assert from "node:assert/strict";
import test from "node:test";

import { fitViewport } from "../../src/hook/viewportScale.ts";

test("short touch duels fit the visible height even below the usual scale floor", () => {
  assert.deepEqual(fitViewport(790, 240, 1000, 920, 0.3, true), {
    rail: 158,
    scale: 0.25,
  });
});

test("a tablet reserves two side panels before fitting the board", () => {
  assert.deepEqual(fitViewport(1000, 720, 1000, 920, 0.3, true), {
    rail: 200,
    scale: 0.6,
  });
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
