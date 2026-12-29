import assert from "node:assert/strict";
import test from "node:test";

import { inDeckPool } from "../../src/api/deckPool.ts";
import { pool408 } from "../../src/assets/408/pool.ts";

const card = (id: number, ot?: number) => ({ id, data: { ot }, text: {} });

test("408 uses the standard pool even for forbidden cards and new releases", () => {
  assert.equal(pool408.size, 2386);
  assert.equal(inDeckPool(card(55144522), "408"), true); // forbidden
  assert.equal(inDeckPool(card(32864), "408"), true); // leading zeroes
  assert.equal(inDeckPool(card(14558127), "408"), false);
  assert.equal(inDeckPool(card(97378827, 3), "408"), false); // absent from the exclusions
  const other = { id: 12345678, data: { alias: 55144522 }, text: {} };
  assert.equal(inDeckPool(other, "408"), false);
});

test("modern availability respects both region bits and old schemas", () => {
  for (const [ot, ocg, tcg] of [
    [0, false, false],
    [1, true, false],
    [2, false, true],
    [3, true, true],
    [9, true, false],
    [11, true, true],
    [undefined, true, true],
  ] as const) {
    assert.equal(inDeckPool(card(1, ot), "ocg"), ocg);
    assert.equal(inDeckPool(card(1, ot), "tcg"), tcg);
  }
});

test("1103 needs the loaded historical pool and ignores modern flags", () => {
  const entry = card(1, 0);
  const cards = new Map([[1, entry]]);
  assert.equal(inDeckPool(entry, "1103"), false);
  assert.equal(inDeckPool(entry, "1103", cards), true);
  assert.equal(inDeckPool(card(2, 3), "1103", cards), false);
  assert.equal(inDeckPool(entry, "408", cards), false);
});
