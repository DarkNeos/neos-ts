import assert from "node:assert/strict";
import test from "node:test";

import {
  fitTargetRows,
  fitViewport,
  FULL_HAND_DESIGN_HEIGHT,
} from "../../src/hook/viewportScale.ts";

test("short touch duels fit the visible height even below the usual scale floor", () => {
  assert.deepEqual(fitViewport(790, 240, 1000, 920, 0.3, "landscapeDuel"), {
    uiScale: 1,
    offsetY: 0,
    rail: 158,
    scale: 0.25,
  });
});

test("a tablet reserves two side panels before fitting the board", () => {
  assert.deepEqual(fitViewport(1000, 720, 1000, 920, 0.3, "landscapeDuel"), {
    uiScale: 1,
    offsetY: 0,
    rail: 200,
    scale: 0.6,
  });
});

test("the lobby and default tablet layout keep their original scale limits", () => {
  assert.deepEqual(fitViewport(800, 500, 1000, 620, 0.3, "default"), {
    uiScale: 1,
    offsetY: 0,
    rail: 0,
    scale: 0.8,
  });
  assert.deepEqual(fitViewport(1600, 1000, 1000, 920, 0.3, "default"), {
    uiScale: 1,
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
    const half = (FULL_HAND_DESIGN_HEIGHT * scale) / 2;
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

test("tall phones give spare height to the reader after fitting the lower rows", () => {
  for (const inset of [0, 34]) {
    const { offsetY, scale } = fitViewport(
      390,
      844,
      1000,
      920,
      0.3,
      "portraitDuel",
      inset,
    );
    const handBottom =
      844 / 2 + offsetY + (FULL_HAND_DESIGN_HEIGHT * scale) / 2;
    assert.equal(844 - handBottom - Math.max(8, inset), 156);
  }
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
      height / 2 + offsetY + (FULL_HAND_DESIGN_HEIGHT * scale) / 2;
    const chainRow = height > 920 ? 64 : 0;
    assert.ok(height - handBottom - inset >= 4 + 44 + 4 + 40 + chainRow - 0.05);
  }
});

test("desktop duels grow until the hand arc or inspector limits them", () => {
  const fit = (w: number, h: number) =>
    fitViewport(w, h, 1000, 920, 0.3, "desktopDuel");
  assert.equal(fit(3840, 2160).uiScale, 2.5);
  assert.equal(fit(1920, 1080).uiScale, 1.25);
  assert.equal(fit(3440, 1440).uiScale, 1440 / 864);
  assert.equal(fit(1600, 1600).scale, 0.9833);
  assert.equal(fit(1280, 704).uiScale, 1);
  assert.equal(fit(3840, 2160).scale, 2.25);
  assert.equal(fit(3440, 1440).scale, fit(2560, 1440).scale);
  assert.equal(fit(1920, 1200).scale, 1.18);
  assert.equal(fit(1280, 704).scale, 0.688);
  assert.equal(fit(1100, 1000).scale, 0.65);
  assert.equal(fit(400, 600).scale, 0.3);
});

test("a mixed picker moves a field row only as far as needed to clear its lower edge", () => {
  const fit = fitTargetRows(70, 190, 120, 260, 0.4);
  assert.ok(fit);
  const { zoom, offset } = fit;
  assert.equal(zoom, 1);
  assert.equal((offset + 70) * 0.4, 120);
  assert.ok((offset + 190) * 0.4 <= 260);
});

test("keep a tappable field row when both sides fit below the picker", () => {
  const fit = fitTargetRows(-190, 190, 100, 180, 0.25);
  assert.ok(fit);
  const { zoom, offset } = fit;
  assert.ok(zoom <= 1 && zoom * 0.25 * 120 >= 24);
  assert.ok((offset - 190 * zoom) * 0.25 >= 100 - 0.01);
  assert.ok((offset + 190 * zoom) * 0.25 <= 180 + 0.01);
});

test("use the full field for distant rows or an exhausted strip", () => {
  assert.equal(fitTargetRows(-315, 315, 100, 180, 0.25), null);
  assert.equal(fitTargetRows(-480, 480, 100, 180, 0.25), null);
  assert.equal(fitTargetRows(70, 190, 180, 180, 0.25), null);
  assert.equal(fitTargetRows(70, 190, 180, 160, 0.25), null);
});
