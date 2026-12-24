import assert from "node:assert/strict";
import { test } from "node:test";

import {
  inLayer,
  intersection,
  panelHeight,
  placeCallout,
} from "../../src/ui/BuildDeck/Tour/placement.ts";

const box = { width: 320, height: 160 };

test("keeps both ends of a move clear and points at the source", () => {
  const screen = { left: 0, top: 0, right: 1100, bottom: 540 };
  const source = { left: 422, top: 220, right: 476, bottom: 300 };
  const side = { left: 420, top: 305, right: 893, bottom: 465 };
  const position = placeCallout(screen, box, source, side);
  assert.equal(position.arrow?.edge, "right");
  assert.ok(position.left + box.width < source.left);
  assert.equal(position.top + position.arrow.offset, 260);
});

test("fits the visible part of a scrolled phone and ignores clipped controls", () => {
  const screen = { left: 24, top: 84, right: 386, bottom: 575 };
  const field = { left: 2, top: 510, right: 384, bottom: 600 };
  const clipped = intersection(screen, field);
  assert.deepEqual(clipped, { ...field, left: 24, bottom: 575 });
  const p = placeCallout(screen, box, clipped);
  assert.equal(p.arrow?.edge, "bottom");
  assert.ok(p.top >= screen.top && p.top + box.height < field.top);
  assert.ok(p.left >= screen.left && p.left + box.width <= screen.right);
  const hidden = intersection(screen, { ...field, top: 575 });
  assert.equal(hidden, undefined);
  assert.equal(placeCallout(screen, box, hidden).arrow, undefined);
});

test("aligns the search field when iOS pans the fixed layer over the keyboard", () => {
  const screen = { left: 0, top: 197, right: 402, bottom: 573 };
  const client = { left: 20, top: 167, right: 382, bottom: 207 };
  const origin = { left: 0, top: -197 };
  const target = inLayer(client, origin);
  assert.deepEqual(intersection(target, screen), {
    left: 20,
    top: 364,
    right: 382,
    bottom: 404,
  });
  const p = placeCallout(screen, { width: 324, height: 136 }, target);
  assert.equal(p.arrow?.edge, "bottom");
  assert.ok(p.top >= screen.top && p.top + 136 + origin.top < client.top);
});

test("keeps a centered search field usable above a small phone keyboard", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 340 };
  const target = { left: 20, top: 150, right: 370, bottom: 190 };
  const width = 324;
  const natural = placeCallout(screen, { width, height: 136 }, target);
  assert.ok(natural.top + 136 <= target.top || natural.top >= target.bottom);
  const height = panelHeight(screen, width, target);
  const compact = placeCallout(screen, { width, height }, target);
  assert.equal(compact.arrow?.edge, "bottom");
  assert.ok(compact.top + height < target.top);
});

test("uses space beyond the drop zone when the gap between targets is too small", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 600 };
  const source = { left: 150, top: 160, right: 200, bottom: 210 };
  const side = { left: 0, top: 300, right: 390, bottom: 400 };
  const size = { width: 324, height: 160 };
  const panel = placeCallout(screen, size, source, side);
  assert.ok(panel.top > side.bottom);
  assert.ok(panel.top + size.height <= screen.bottom);
  assert.equal(panel.arrow?.edge, "top");
});

test("fits a short panel between two targets without room for an arrow", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 300 };
  const source = { left: 170, top: 50, right: 220, bottom: 100 };
  const side = { left: 0, top: 165, right: 390, bottom: 300 };
  const width = 324;
  const height = panelHeight(screen, width, source, side);
  assert.equal(height, 60);
  for (const [from, to] of [
    [source, side],
    [side, source],
  ]) {
    const panel = placeCallout(screen, { width, height }, from, to);
    assert.ok(panel.top > source.bottom && panel.top + height < side.top);
    assert.equal(panel.arrow, undefined);
  }
});

test("shortens the panel above a tall Side Deck instead of blocking the drop", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 600 };
  const source = { left: 150, top: 150, right: 200, bottom: 200 };
  const side = { left: 0, top: 280, right: 390, bottom: 600 };
  const width = 324;
  const height = panelHeight(screen, width, source, side);
  const panel = placeCallout(screen, { width, height }, source, side);
  assert.equal(height, 120);
  assert.equal(panel.arrow?.edge, "bottom");
  assert.ok(panel.top >= 12 && panel.top + height < source.top);
});

test("anchors to the visible Side Deck after the source scrolls out of view", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 420 };
  const side = { left: 10, top: 160, right: 380, bottom: 420 };
  const width = 324;
  const height = panelHeight(screen, width, undefined, side);
  const panel = placeCallout(screen, { width, height }, undefined, side);
  assert.equal(height, 130);
  assert.equal(panel.arrow?.edge, "bottom");
  assert.ok(panel.top + height < side.top);
});

test("uses horizontal space beside both zones when the Side Deck is wider", () => {
  const screen = { left: 0, top: 0, right: 844, bottom: 390 };
  const source = { left: 350, top: 90, right: 400, bottom: 160 };
  const side = { left: 300, top: 170, right: 480, bottom: 365 };
  const size = { width: 324, height: 160 };
  const panel = placeCallout(screen, size, source, side);
  assert.ok(panel.left > side.right);
  assert.equal(panel.arrow?.edge, "left");
  const mirrored = (r: typeof source) => ({
    ...r,
    left: screen.right - r.right,
    right: screen.right - r.left,
  });
  const opposite = placeCallout(screen, size, mirrored(source), mirrored(side));
  assert.ok(opposite.left + size.width < mirrored(side).left);
  assert.equal(opposite.arrow?.edge, "right");
});

test("leaves a full-width field clear in a 220px keyboard viewport", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 220 };
  const field = { left: 0, top: 90, right: 390, bottom: 130 };
  const height = panelHeight(screen, 324, field);
  const panel = placeCallout(screen, { width: 324, height }, field);
  assert.equal(height, 60);
  assert.ok(panel.top >= 12 && panel.top + height < field.top);
});

test("keeps a menu item clear even if the rest of the menu fills the screen", () => {
  const screen = { left: 0, top: 0, right: 390, bottom: 220 };
  const item = { left: 110, top: 34, right: 375, bottom: 74 };
  const menu = { left: 110, top: 0, right: 375, bottom: 220 };
  const width = 324;
  const height = panelHeight(screen, width, item, menu);
  const panel = placeCallout(screen, { width, height }, item, menu);
  assert.ok(panel.top >= item.bottom);
  assert.ok(panel.top + height <= screen.bottom);
});
