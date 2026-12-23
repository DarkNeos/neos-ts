import assert from "node:assert/strict";
import test from "node:test";
import { allowsAgent } from "../../src/container/sessionSource.ts";
import {
  createSession,
  type Projection,
} from "../../src/service/duel/agent/session.ts";

test("only dedicated Agent room sources can open a session", () => {
  for (const source of ["practice", "ai", "training"])
    assert.equal(allowsAgent(source), true);
  for (const source of [
    "athletic",
    "entertain",
    "private",
    "watch",
    "custom",
    "replay",
    undefined,
    "AI#practice",
    { mode: "ai" },
    ["training"],
  ])
    assert.equal(allowsAgent(source), false);
});

function setup(timeout = 5000, mode: "observe" | "play" = "play") {
  const sent: string[] = [];
  const counts = () => ({ hand: 5, deck: 35, extra: 0 });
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
      counts: { self: counts(), opponent: counts() },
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
  session.publish();
  const initial = api.observe()!;
  const { requestId, revision, actions } = initial;
  const answer = { requestId, revision, actionId: actions[0].id };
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

test("replacement invalidates pending reads before the next publication", async () => {
  const { api, session, prompt, answer, sent, disconnect } = setup();
  const pending = api.waitForDecision(answer.requestId);
  disconnect();
  prompt.requestId++;
  session.publish();
  assert.equal(await pending, null);
  assert.equal(await api.stopped, "changed");
  assert.equal(api.observe(), null);
  assert.equal(await api.waitForDecision(), null);
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, []);
});

test("detached single read without play", async () => {
  const { api, initial, prompt, answer, sent } = setup(5000, "observe");
  initial.life.self = 1;
  initial.actions[0].description = "forged";
  assert.equal(prompt.board.life.self, 8000);
  assert.equal(prompt.choices[0].description, "PHASE end");
  assert.equal(await api.waitForDecision(), null);
  assert.equal(api.observe(), null);
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, []);
  api.stop();
});

test("clock ticks preserve a single submission", () => {
  const { prompt, api, answer, sent } = setup();
  prompt.board.seconds.self = 9;
  assert.equal(api.act(answer), "submitted");
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, ["end"]);
  api.stop();
});

test("a stale revision or absent choice does not relinquish control", () => {
  const { api, answer, sent } = setup();
  assert.equal(api.act({ ...answer, revision: -1 }), "rejected");
  assert.equal(api.act({ ...answer, actionId: "unoffered" }), "rejected");
  assert.equal(api.act(answer), "submitted");
  assert.deepEqual(sent, ["end"]);
  api.stop();
});

test("reject queued calls past the CLI deadline", async () => {
  const { api, answer, sent } = setup();
  assert.equal(api.act(answer, Date.now() - 1), "rejected");
  assert.equal(await api.stopped, "timeout");
  assert.deepEqual(sent, []);
});

test("identical options wake a fresh request", async () => {
  const { session, api, answer, prompt, sent } = setup();
  const waiting = api.waitForDecision(1);
  prompt.requestId++;
  session.publish();
  const next = await waiting;
  assert.equal(next?.requestId, 2);
  assert.ok(next!.revision > answer.revision);
  assert.equal(api.act({ ...answer, requestId: 999 }), "rejected");
  assert.equal(api.observe()?.requestId, 2);
  assert.equal(api.act(answer), "rejected");
  assert.equal(api.observe()?.requestId, 2);
  assert.deepEqual(sent, []);
  api.stop();
});

test("continue through a non-actionable update until a decision arrives", async () => {
  const { session, api, prompt, answer } = setup();
  const pending = api.waitForDecision(1);
  const choices = prompt.choices;
  prompt.choices = [];
  prompt.requestId++;
  session.publish();
  prompt.requestId++;
  prompt.prompt = "battle";
  prompt.board.actor = "opponent";
  prompt.choices = choices;
  session.publish();
  assert.equal((await pending)?.prompt, "battle");
  assert.equal(api.act(answer), "rejected");
  assert.equal(api.observe()?.requestId, 3);
  session.stop("finished");
  assert.equal(await api.stopped, "finished");
});

for (const cause of [
  "board",
  "illegal",
  "connection",
  "stop",
  "finished",
  "timeout",
]) {
  test(`${cause} invalidates pending work and never retries`, async () => {
    const { api, prompt, answer, disconnect, sent, session } = setup(
      cause === "timeout" ? 20 : 5000,
    );
    const waiting = api.waitForDecision(1);
    if (cause === "board") prompt.board.life.self--;
    if (cause === "illegal") answer.actionId = "invented";
    if (cause === "connection") disconnect();
    if (cause === "stop") api.stop();
    if (cause === "finished") session.stop("finished");
    if (cause === "timeout") assert.equal(await api.stopped, "timeout");
    assert.equal(api.act(answer), "rejected");
    if (cause === "board" || cause === "illegal") {
      assert.equal(api.observe()?.requestId, answer.requestId);
      api.stop();
    }
    assert.equal(await waiting, null);
    assert.equal(api.observe(), null);
    assert.deepEqual(sent, []);
  });
}

for (const invalid of ["missing", "throwing", "recursive", "revoked"]) {
  test(invalid + " answer releases the waiter", async () => {
    const { api, sent, answer } = setup();
    const waiting = api.waitForDecision(answer.requestId);
    const bad =
      invalid === "missing"
        ? null
        : {
            ...answer,
            get actionId() {
              if (invalid === "throwing") throw Error("unreadable");
              if (invalid === "revoked") api.stop();
              else api.act(answer);
              return answer.actionId;
            },
          };
    assert.equal(api.act(bad as typeof answer), "rejected");
    assert.equal(api.act(answer), "rejected");
    assert.equal(await waiting, null);
    assert.equal(
      await api.stopped,
      invalid === "revoked" ? "stopped" : "changed",
    );
    assert.deepEqual(sent, []);
  });
}

test("unknown dispatch outcome is final and redacted", async () => {
  const { api, prompt, sent, answer } = setup();
  const pending = api.waitForDecision(answer.requestId);
  prompt.choices[0].submit = () => {
    sent.push("end");
    throw new Error("private transport detail");
  };
  assert.throws(() => api.act(answer), {
    message: "Submission outcome unknown",
  });
  assert.equal(await pending, null);
  assert.equal(api.act(answer), "rejected");
  assert.deepEqual(sent, ["end"]);
});

test("optional appearance never invokes an answer accessor", () => {
  const { api, answer, sent } = setup();
  const receipt = api.act({
    ...answer,
    get model(): string {
      api.stop();
      throw Error("cosmetic accessor");
    },
  });
  assert.equal(receipt, "submitted");
  assert.deepEqual(sent, ["end"]);
  api.stop();
});
