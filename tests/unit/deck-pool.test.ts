import assert from "node:assert/strict";
import test from "node:test";

import { deckPoolIssue, inDeckPool } from "../../src/api/deckPool.ts";
import { parse408Rows } from "../../src/api/pool408.ts";

const card = (id: number, ot?: number) => ({ id, data: { ot }, text: {} });

const header = ["序号", "8位密码"];

test("408 uses the current passwords regardless of OT and aliases", () => {
  const pool408 = parse408Rows(header, [
    ["1", "55144522"],
    ["2", "00032864"],
  ]);
  const selection = { environment: "408", pool408 } as const;
  assert.deepEqual([...pool408], [55144522, 32864]);
  assert.equal(inDeckPool(card(55144522, 0), selection), true);
  assert.equal(inDeckPool(card(32864), selection), true);
  assert.equal(inDeckPool(card(14558127, 3), selection), false);
  const other = { id: 12345678, data: { alias: 55144522 }, text: {} };
  assert.equal(inDeckPool(other, selection), false);
  const next = {
    ...selection,
    pool408: parse408Rows(header, [["1", "14558127"]]),
  };
  assert.equal(inDeckPool(card(55144522), next), false);
  assert.equal(inDeckPool(card(14558127), next), true);
});

test("408 rejects shifted columns, empty tables and bad rows as a whole", () => {
  assert.throws(
    () => parse408Rows(["序号", "", "8位密码"], [["1", "10", "20"]]),
    /408/,
  );
  for (const duplicate of header)
    assert.throws(
      () => parse408Rows([...header, duplicate], [["1", "10", "20"]]),
      /408/,
    );
  const first = ["1", "10"];
  for (const rows of [
    [],
    [first, ["3", "20"]],
    [first, ["2", "00000010"]],
    [first, ["2", "12x"]],
    [first, ["2", "0"]],
    [first, ["2", "123456789"]],
    [first, ["2", "20", "30"]],
    [first, ["2"]],
  ])
    assert.throws(() => parse408Rows(header, rows), /408/);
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
