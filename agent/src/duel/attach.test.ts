import assert from "node:assert/strict";
import test from "node:test";
import type { Decision } from "../../../src/service/duel/agent/session.ts";
import { buildAttachedRequest } from "./attachedRequest.ts";
import { fixtureDecision } from "./attach.ts";

const snapshot = {
  requestId: 15,
  revision: 3,
  perspective: "second",
  turn: 2,
  phase: "MAIN1",
  actor: "self",
  life: { self: 8000, opponent: 8000 },
  seconds: { self: 10, opponent: null },
  counts: {
    self: { hand: 1, deck: 30, extra: 0 },
    opponent: { hand: 5, deck: 30, extra: 0 },
  },
  cards: [
    {
      side: "self",
      zone: "HAND",
      sequence: 0,
      position: "hand",
      id: "c2",
      code: 15025844,
    },
  ],
  events: [],
  chains: [],
  prompt: "idle",
  actions: [
    { id: "a15_1", description: "SUMMON c2 Mystical Elf self HAND[0]" },
  ],
} satisfies Decision;

test("only semantic state and public candidates enter a provider request", () => {
  const extra = {
    ...snapshot,
    endpoint: "private",
    raw: "private",
    actions: [
      { ...snapshot.actions[0], response: 123456789, execute: () => false },
    ],
  };
  const request = buildAttachedRequest(extra);
  assert.equal(request.stepId, 15);
  assert.deepEqual(request.legalActions, snapshot.actions);
  assert.doesNotMatch(
    JSON.stringify(request),
    /private|123456789|execute|endpoint/,
  );
});

test("fixture plays an identified Elf and refuses an unknown choice", () => {
  assert.equal(fixtureDecision(snapshot).actionId, "a15_1");
  assert.throws(() =>
    fixtureDecision({
      ...snapshot,
      actions: [{ id: "a15_2", description: "other" }],
    }),
  );
});
