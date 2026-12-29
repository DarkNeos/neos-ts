import assert from "node:assert/strict";
import test from "node:test";

import { deckPoolIssue, inDeckPool } from "../../src/api/deckPool.ts";
import { parse408Pool } from "../../src/api/pool408.ts";
import { pool408Table } from "../helpers/pool408.ts";

const card = (id: number, ot?: number) => ({ id, data: { ot }, text: {} });

test("408 trusts only the current password column, regardless of OT, aliases or other links", () => {
  const pool408 = parse408Pool(
    pool408Table(55144522, "00032864") +
      '<a href="https://ygocdb.com/?search=14558127">link</a>',
  );
  const selection = { environment: "408", pool408 } as const;
  assert.deepEqual([...pool408], [55144522, 32864]);
  assert.equal(inDeckPool(card(55144522, 0), selection), true);
  assert.equal(inDeckPool(card(32864), selection), true);
  assert.equal(inDeckPool(card(14558127, 3), selection), false);
  const other = { id: 12345678, data: { alias: 55144522 }, text: {} };
  assert.equal(inDeckPool(other, selection), false);
  const next = { ...selection, pool408: parse408Pool(pool408Table(14558127)) };
  assert.equal(inDeckPool(card(55144522), next), false);
  assert.equal(inDeckPool(card(14558127), next), true);
});

test("408 refuses empty, incomplete and malformed responses as a whole", () => {
  const valid = pool408Table(10, 20);
  for (const bad of [
    "<html>Unavailable</html>",
    pool408Table(),
    valid.slice(0, -10),
    valid.replace("8位密码", "编号"),
    valid.replace("</tr>\n", ""),
    valid.replace("<span>2</span>", "<span>3</span>"),
    pool408Table(10, "00000010"),
    pool408Table(10, "12x"),
    pool408Table(10, 0),
    pool408Table(10, 123456789),
  ])
    assert.throws(() => parse408Pool(bad), /408/);
});

test("408 cannot use modern or 1103 cards while pending or after failure", () => {
  const entry = card(1, 3);
  const selection = {
    environment: "408",
    pool1103: { cards: new Map([[1, entry]]) },
  } as const;
  assert.equal(deckPoolIssue(selection), "DeckSelect:Loading");
  assert.equal(inDeckPool(entry, selection), false);
  const failed = { ...selection, pool408: null };
  assert.equal(deckPoolIssue(failed), "BuildDeck:Load408Failed");
  assert.equal(inDeckPool(entry, failed), false);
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
    assert.equal(inDeckPool(card(1, ot), { environment: "ocg" }), ocg);
    assert.equal(inDeckPool(card(1, ot), { environment: "tcg" }), tcg);
  }
});

test("1103 needs the loaded historical pool and ignores modern flags", () => {
  const entry = card(1, 0);
  const cards = new Map([[1, entry]]);
  assert.equal(inDeckPool(entry, { environment: "1103" }), false);
  assert.equal(
    inDeckPool(entry, { environment: "1103", pool1103: { cards } }),
    true,
  );
  assert.equal(
    inDeckPool(card(2, 3), { environment: "1103", pool1103: { cards } }),
    false,
  );
  assert.equal(
    inDeckPool(entry, { environment: "408", pool1103: { cards } }),
    false,
  );
});
