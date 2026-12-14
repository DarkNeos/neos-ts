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

test("portrait phones fit both hands between the inspection panels", () => {
  assert.equal(
    fitViewport(375, 812, 1000, 920, 0.3, "portraitDuel").scale,
    0.375,
  );
  // A wrapped toolbar or an open field confirmation takes space from the bottom.
  const { scale, offsetY } = fitViewport(
    280,
    480,
    1000,
    920,
    0.3,
    "portraitDuel",
    358,
  );
  assert.equal(scale, 0.1563);
  assert.equal(offsetY, -61);
});

test("portrait choices and chains retain a usable row on both sides of the scaled hands", () => {
  for (const [width, height, toolbar] of [
    [320, 568, 514],
    [390, 664, 610],
    [390, 797, 743],
    [390, 844, 756],
  ]) {
    const { scale, offsetY } = fitViewport(
      width,
      height,
      1000,
      920,
      0.3,
      "portraitDuel",
      toolbar,
    );
    const center = height / 2 + offsetY;
    const halfBoard = (TOUCH_DUEL_DESIGN_HEIGHT * scale) / 2;
    // Four pixels separate each panel from the hand. Allow for scale rounding.
    assert.ok(center - halfBoard - 4 >= 99.9);
    assert.ok(toolbar - 4 - (center + halfBoard + 4) >= 95.9);
  }
});

test("a choice and lower chain share portrait space without clipping the hands", () => {
  for (const [width, height, top, bottom] of [
    [390, 797, 190, 743],
    [375, 680, 208, 558],
    [390, 844, 265, 784],
  ]) {
    const fit = fitViewport(
      width,
      height,
      1000,
      920,
      0.3,
      "portraitDuel",
      bottom,
      top,
    );
    const center = height / 2 + fit.offsetY;
    const half = (fit.scale * TOUCH_DUEL_DESIGN_HEIGHT) / 2;
    assert.ok(center - half >= top - 0.05);
    assert.ok(center + half <= bottom - 104 + 0.05);
    assert.ok(fit.scale <= width / 1000);
  }
});

test("an empty inspector leaves the field its first 216 pixels", () => {
  for (const available of [175, 220, 250, 264, 300]) {
    const top = 48;
    const fit = fitViewport(
      320,
      480,
      1000,
      920,
      0.3,
      "portraitDuel",
      top + available,
      top,
      "field",
    );
    assert.ok(
      fit.scale * TOUCH_DUEL_DESIGN_HEIGHT >= Math.min(216, available) - 0.05,
    );
  }
});

test("a docked choice uses the spare portrait height before reducing the board", () => {
  for (const bottom of [374, 425, 440]) {
    const top = 196;
    const { scale, offsetY } = fitViewport(
      320,
      480,
      1000,
      920,
      0.3,
      "portraitDuel",
      bottom,
      top,
      "dock",
    );
    const half = (scale * TOUCH_DUEL_DESIGN_HEIGHT) / 2;
    const center = 240 + offsetY;
    assert.ok(center - half >= top - 0.05);
    assert.ok(center + half <= bottom + 0.05);
    assert.ok(2 * half >= Math.min(216, bottom - top) - 0.05);
  }
});
