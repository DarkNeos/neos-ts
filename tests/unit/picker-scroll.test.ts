import assert from "node:assert/strict";
import test from "node:test";

import {
  pickerDragScroll,
  pickerThumb,
} from "../../src/ui/Duel/PlayMat/FieldSelection/usePickerScroll.ts";

test("a fitting or unmeasured card row needs no scroll indicator", () => {
  assert.equal(pickerThumb(0, 720, 0), undefined);
  assert.equal(pickerThumb(300, 260, 0), undefined);
  assert.equal(pickerThumb(300, 300, 0), undefined);
});

test("the indicator follows the visible fraction and stays inside the track", () => {
  assert.deepEqual(pickerThumb(300, 1200, -20), { width: 0.25, offset: 0 });
  assert.deepEqual(pickerThumb(300, 1200, 450), { width: 0.25, offset: 0.375 });
  assert.deepEqual(pickerThumb(300, 1200, 920), { width: 0.25, offset: 0.75 });
  const end = pickerThumb(300, 15000, 14700)!;
  assert.ok(end.width > 300 / 15000);
  assert.equal(end.width + end.offset, 1);
});

test("dragging the track maps pointer travel to the whole scroll range", () => {
  // view / total = 1/4 leaves three quarters of the track for the thumb to move.
  assert.equal(pickerDragScroll(0, 135, 300, 1200, 360), 450);
  assert.equal(pickerDragScroll(0, 0, 300, 1200, 360), 0);
  assert.equal(pickerDragScroll(450, -135, 300, 1200, 360), 0);
  assert.equal(pickerDragScroll(0, 10000, 300, 1200, 360), 900);
  assert.equal(pickerDragScroll(900, -10000, 300, 1200, 360), 0);
});

test("a minimum-width thumb or a fitting row cannot be dragged", () => {
  assert.equal(pickerDragScroll(0, 165.6, 300, 6000, 360), 2850);
  assert.equal(pickerDragScroll(0, 100, 300, 300, 360), 0);
  assert.equal(pickerDragScroll(0, 100, 300, 1200, 0), 0);
});
