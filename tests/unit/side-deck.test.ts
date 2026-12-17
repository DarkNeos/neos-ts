import assert from "node:assert/strict";
import test from "node:test";

import { moveSideCard } from "../../src/ui/Side/moveSideCard.ts";

const deck = { deckName: "Siding", main: [1, 2, 1], extra: [3], side: [4] };

test("a transfer removes just the chosen copy and appends it without editing the reset deck", () => {
  const moved = moveSideCard(deck, "main", "side", 1, 2);
  assert.deepEqual(moved, { ...deck, main: [1, 2], side: [4, 1] });
  assert.deepEqual(deck.main, [1, 2, 1]);
  assert.deepEqual(deck.side, [4]);
  assert.equal(moved.extra, deck.extra);
});

test("a stale selection, missing card or same-zone move keeps the draft intact", () => {
  assert.equal(moveSideCard(deck, "main", "side", 1, 1), deck);
  assert.equal(moveSideCard(deck, "side", "main", 4, 1), deck);
  assert.equal(moveSideCard(deck, "extra", "side", 9), deck);
  assert.equal(moveSideCard(deck, "side", "side", 4, 0), deck);
});
