import assert from "node:assert/strict";
import test from "node:test";

import {
  agentMascot,
  clearMascot,
  finishGesture,
  withMascot,
} from "../../src/service/duel/agent/mascot.ts";
import { notifyDuelAction } from "../../src/stores/duelAction.ts";

test.afterEach(clearMascot);

test("a gesture needs a live, accepted Agent action", () => {
  const grant = new AbortController();
  const run = (send: () => boolean) => withMascot("Claude", grant.signal, send);
  run(() => true);
  run(() => {
    notifyDuelAction("card", "human", "edit");
    return true;
  });
  run(() => {
    notifyDuelAction("card", "agent");
    return false;
  });
  assert.throws(() =>
    run(() => {
      throw Error("send failed");
    }),
  );
  notifyDuelAction("card", "agent");
  assert.equal(agentMascot.idleModel, null);
  run(() => {
    grant.abort();
    notifyDuelAction("card", "agent");
    return true;
  });
  assert.equal(agentMascot.idleModel, null);
  assert.equal(agentMascot.gestures.length, 0);
});

test("bursts retain distinct beats and old timers cannot affect a new model", () => {
  const { signal } = new AbortController();
  function move(stage: "edit" | "submit", model?: string) {
    return withMascot(model, signal, () => {
      notifyDuelAction("card", "agent", stage);
      return true;
    });
  }
  for (let i = 0; i < 10; i++) move("edit", "gpt-5");
  move("submit", "GPT");
  assert.equal(agentMascot.idleModel, "GPT");
  assert.deepEqual(
    agentMascot.gestures.map((g) => g.stage),
    ["edit", "edit", "submit"],
  );
  const [first, second] = agentMascot.gestures;
  finishGesture(first.id);
  assert.equal(agentMascot.gestures[0].id, second.id);
  move("submit");
  assert.deepEqual(
    agentMascot.gestures.map((g) => g.model),
    ["GPT", "GPT", "Robot"],
  );
  finishGesture(second.id);
  finishGesture(agentMascot.gestures[0].id);
  finishGesture(second.id);
  assert.equal(agentMascot.idleModel, "Robot");
  assert.equal(agentMascot.gestures.length, 1);
  finishGesture(agentMascot.gestures[0].id);
  assert.equal(agentMascot.gestures.length, 0);
  assert.equal(agentMascot.idleModel, "Robot");
});
