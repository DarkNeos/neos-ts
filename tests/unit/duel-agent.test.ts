import assert from "node:assert/strict";
import test from "node:test";
import {
  createSession,
  type Projection,
} from "../../src/service/duel/agent/session.ts";

function setup(timeout = 5000, mode: "observe" | "play" = "play") {
  const sent: string[] = [];
  const prompt: Projection = {
    requestId: 1,
    prompt: "idle",
    board: {
      life: { self: 8000, opponent: 8000 },
      perspective: "second",
      turn: 2,
      phase: "MAIN1",
      actor: "self",
      seconds: { self: 10, opponent: null },
      counts: {
        self: { hand: 5, deck: 35, extra: 0 },
        opponent: { hand: 5, deck: 35, extra: 0 },
      },
      cards: [],
      chains: [],
      events: [],
    },
    choices: [
      {
        description: "PHASE end",
        submit: () => {
          sent.push("end");
          return true;
        },
      },
    ],
  };
  let valid = true;
  const session = createSession(
    mode,
    () => (valid ? prompt : undefined),
    () => {
      valid = false;
    },
    timeout,
  );
  const { api } = session;
  const initial = api.observe()!;
  const answer = {
    requestId: initial.requestId,
    revision: initial.revision,
    actionId: initial.actions[0].id,
  };
  return {
    api,
    session,
    initial,
    prompt,
    answer,
    sent,
    disconnect: () => {
      valid = false;
    },
  };
}

test("authorized reads are detached and read permission cannot submit", async () => {
  const { api, initial, answer, sent } = setup(5000, "observe");
  initial.life.self = 1;
  initial.actions[0].description = "forged";
  const state = await api.waitForDecision();
  assert.equal(state?.life.self, 8000);
  assert.equal(state?.actions[0].description, "PHASE end");
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, []);
  api.stop();
});

test("time can advance while one submission consumes the prompt", () => {
  const { prompt, api, answer, sent } = setup();
  prompt.board.seconds.self = 9;
  assert.equal(api.act(answer), "submitted");
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, ["end"]);
  api.stop();
});

test("event wait wakes for a fresh id even when the options look identical", async () => {
  const { session, api, answer, prompt, sent } = setup();
  const waiting = api.waitForDecision(1);
  prompt.requestId++;
  session.publish();
  const next = await waiting;
  assert.equal(next?.requestId, 2);
  assert.ok(next!.revision > answer.revision);
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, []);
  api.stop();
});

for (const cause of [
  "board",
  "illegal",
  "connection",
  "stop",
  "unsupported",
  "timeout",
]) {
  test(`${cause} invalidates pending work and never retries`, async () => {
    const { api, prompt, answer, disconnect, sent, session } = setup(
      cause === "timeout" ? 20 : 5000,
    );
    const waiting = api.waitForDecision(1);
    switch (cause) {
      case "board":
        prompt.board.life.self--;
        break;
      case "illegal":
        answer.actionId = "invented";
        break;
      case "connection":
        disconnect();
        break;
      case "stop":
        api.stop();
        break;
      case "unsupported":
        prompt.choices = [];
        session.publish();
        break;
      case "timeout":
        assert.equal(await api.stopped, "timeout");
        break;
    }
    assert.equal(api.act(answer), "rejected");
    assert.equal(await waiting, null);
    assert.equal(api.observe(), null);
    assert.deepEqual(sent, []);
  });
}
