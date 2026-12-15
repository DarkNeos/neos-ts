import assert from "node:assert/strict";
import test from "node:test";

import {
  fitViewport,
  TOUCH_DUEL_DESIGN_HEIGHT,
} from "../../src/hook/viewportScale.ts";

test("short touch duels fit the visible height even below the usual scale floor", () => {
  assert.deepEqual(fitViewport(790, 240, 1000, 920, 0.3, "landscapeDuel"), {
    offsetY: 0,
    rail: 158,
    scale: 0.25,
  });
});

test("a tablet reserves two side panels before fitting the board", () => {
  assert.deepEqual(fitViewport(1000, 720, 1000, 920, 0.3, "landscapeDuel"), {
    offsetY: 0,
    rail: 200,
    scale: 0.6,
  });
});

test("the lobby and desktop keep their original scale limits", () => {
  assert.deepEqual(fitViewport(800, 500, 1000, 620, 0.3, "default"), {
    offsetY: 0,
    rail: 0,
    scale: 0.8,
  });
  assert.deepEqual(fitViewport(1600, 1000, 1000, 920, 0.3, "default"), {
    offsetY: 0,
    rail: 0,
    scale: 1,
  });
});

test("portrait hands leave room for a question and lower controls", () => {
  for (const [width, height] of [
    [280, 480],
    [320, 568],
    [375, 667],
    [390, 797],
    [390, 844],
    [600, 600],
  ]) {
    const { scale, offsetY } = fitViewport(
      width,
      height,
      1000,
      920,
      0.3,
      "portraitDuel",
    );
    const center = height / 2 + offsetY;
    const half = (TOUCH_DUEL_DESIGN_HEIGHT * scale) / 2;
    // Include life, a scrollable question, a field action and the toolbar.
    assert.ok(center - half >= 152 - 0.05);
    assert.ok(height - center - half >= 100 - 0.05);
    assert.ok(2 * half >= 228 - 0.05);
    assert.ok(scale <= width / 960 + 0.00005);
  }
});

test("portrait fits a larger field while leaving space for both tilted stacks", () => {
  const tall = fitViewport(390, 797, 1000, 920, 0.3, "portraitDuel");
  const short = fitViewport(320, 480, 1000, 920, 0.3, "portraitDuel");
  assert.equal(tall.scale, 0.4063);
  assert.equal(short.scale, 0.2375);
});

test("portrait reserves the safe inset with both a chain and field actions", () => {
  for (const [width, height] of [
    [320, 480],
    [460, 780],
    [600, 920],
    [600, 921],
  ]) {
    const inset = 34;
    const { scale, offsetY } = fitViewport(
      width,
      height,
      1000,
      920,
      0.3,
      "portraitDuel",
      inset,
    );
    const handBottom =
      height / 2 + offsetY + (TOUCH_DUEL_DESIGN_HEIGHT * scale) / 2;
    const chainRow = height > 920 ? 64 : 0;
    assert.ok(height - handBottom - inset >= 4 + 44 + 4 + 40 + chainRow - 0.05);
  }
});
