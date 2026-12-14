import assert from "node:assert/strict";
import { test } from "node:test";

import type { Container } from "../../src/container/index.ts";
import { finishNegatedLinks } from "../../src/service/duel/chainSolved.ts";

test("a shrinking core stack retires negated activations by number, keeping history", () => {
  const trigger = { controller: 0, zone: 3, sequence: 0 };
  const block = { chainIndex: [1, 2] };
  const chainCards = [
    { negated: "activation", solved: false, resolving: false },
    { negated: "activation", solved: false, resolving: true },
    { negated: "effect", solved: true, resolving: false },
  ];
  const chains = [trigger, trigger];
  const container = {
    context: {
      matStore: { chainCards, chains },
      placeStore: { of: () => block },
    },
  } as unknown as Container;

  finishNegatedLinks(container, 2);
  assert.equal(chainCards[1].resolving, true);
  assert.deepEqual(block.chainIndex, [1, 2]);
  finishNegatedLinks(container, 1);
  finishNegatedLinks(container, 1);
  assert.deepEqual(block.chainIndex, [1]);
  assert.deepEqual(chains, [trigger]);
  assert.deepEqual(
    chainCards.map((link) => link.solved),
    [false, true, true],
  );
  assert.equal(chainCards[1].resolving, false);

  chainCards[0].resolving = true;
  finishNegatedLinks(container, 0);
  assert.deepEqual(block.chainIndex, []);
  assert.deepEqual(chains, []);
  assert.equal(chainCards[0].resolving, false);
  assert.deepEqual(
    chainCards.map((link) => link.negated),
    ["activation", "activation", "effect"],
  );
});

test("an observation does not implicitly solve ordinary or effect-disabled links", () => {
  const chainCards = [{ solved: false }, { solved: false, negated: "effect" }];
  const container = {
    context: { matStore: { chainCards } },
  } as unknown as Container;
  finishNegatedLinks(container, 0);
  assert.deepEqual(
    chainCards.map((link) => link.solved),
    [false, false],
  );
});
