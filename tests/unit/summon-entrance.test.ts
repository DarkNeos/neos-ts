import assert from "node:assert/strict";
import test from "node:test";

import { summonEntrance } from "../../src/ui/Duel/PlayMat/SummonEffect/entrance.ts";

test("the entrance follows the exact printed ID and copies only its caption", () => {
  const card = {
    id: 46986414,
    text: { name: "Localized name" },
    data: { atk: 2500, def: 2100 },
  };
  assert.deepEqual(summonEntrance(card), {
    theme: "seal",
    name: "Localized name",
    atk: 2500,
    def: 2100,
  });
  assert.equal(summonEntrance({ ...card, id: 89631139 })?.theme, "beam");
  assert.equal(
    summonEntrance({ ...card, id: 1, data: { ...card.data, alias: card.id } }),
    undefined,
  );
});

test("missing name or stats keep the short zone presentation", () => {
  const card = {
    id: 89631139,
    text: { name: "Test" },
    data: { atk: 3000, def: 2500 },
  };
  assert.equal(summonEntrance({ ...card, text: {} }), undefined);
  assert.equal(summonEntrance({ ...card, data: { atk: 3000 } }), undefined);
  assert.equal(summonEntrance({ ...card, data: { def: 2500 } }), undefined);
});
