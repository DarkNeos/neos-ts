import assert from "node:assert/strict";
import test from "node:test";
import { takeGrant, type GrantHandle } from "./duelPage.ts";
import { loadAgentConfig } from "../config.ts";
import type {
  Decision,
  DuelAgent,
} from "../../../src/service/duel/agent/session.ts";
import { buildAttachedRequest } from "./attachedRequest.ts";
import { fixtureDecision, runAttached } from "./attach.ts";

function settings(command: string, ...args: string[]) {
  const base = ["--cdp-port", "9222", "--base-url", "http://localhost:5173"];
  return loadAgentConfig([command, ...base, ...args]);
}

const stub = (...args: string[]) =>
  settings("attach-play", "--llm-provider", "stub", ...args);

function handleFor(api: DuelAgent): GrantHandle {
  return { evaluate: async (fn, arg) => fn(api, arg!) };
}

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

test("provider request drops private fields", () => {
  const ref = {
    side: "self" as const,
    zone: "MZONE",
    sequence: 1,
    uuid: "private",
    code: "private",
  };
  const extra = {
    ...snapshot,
    endpoint: "private",
    raw: "private",
    cards: [{ ...snapshot.cards[0], debug: "private" }],
    attackDeclaration: {
      attacker: ref,
      directAttack: false,
      target: ref,
      raw: "private",
    },
    chains: [
      { side: "self" as const, solved: true, raw: "private", targets: [ref] },
    ],
    counts: {
      ...snapshot.counts,
      self: { ...snapshot.counts.self, data: "private" },
    },
    events: ["self MOVE", "opponent private"],
    actions: [
      { ...snapshot.actions[0], response: 123456789, execute: () => false },
    ],
  };
  const request = buildAttachedRequest(extra);
  assert.equal(request.stepId, 15);
  assert.match(JSON.stringify(request), /self MOVE/);
  assert.match(
    JSON.stringify(request),
    /"targets":\[\{"side":"self","zone":"MZONE"/,
  );
  assert.match(JSON.stringify(request), /"attackDeclaration":/);
  assert.deepEqual(request.legalActions, snapshot.actions);
  assert.doesNotMatch(
    JSON.stringify(request),
    /private|123456789|execute|endpoint/,
  );
});

test("fixture requires a known choice", () => {
  assert.equal(fixtureDecision(snapshot).actionId, "a15_1");
  assert.throws(() =>
    fixtureDecision({
      ...snapshot,
      actions: [{ id: "a15_2", description: "other" }],
    }),
  );
});

for (const scenario of [
  "queued interrupt",
  "early revocation",
  "finish before rejection",
  "finish before lost receipt",
] as const) {
  test("attached client waits for " + scenario, async () => {
    const config = await stub("--action-timeout-ms", "5000");
    const events: string[] = [];
    const queue = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const api: DuelAgent = {
      observe: () => snapshot,
      stopped: queue.promise.then(() =>
        scenario === "early revocation"
          ? "changed"
          : scenario.startsWith("finish")
          ? "finished"
          : "stopped",
      ),
      waitForDecision: async () => {
        events.push("read");
        if (scenario === "early revocation") {
          started.resolve();
          return null;
        }
        return snapshot;
      },
      act: () => {
        if (scenario === "finish before rejection") return "rejected";
        if (scenario === "finish before lost receipt") throw new Error("lost");
        events.push("submitted");
        return "submitted";
      },
      stop: () => events.push("cleanup"),
    };
    const handle: GrantHandle = {
      async evaluate(fn, arg) {
        if (arg && typeof arg === "object" && "answer" in arg) {
          started.resolve();
          await queue.promise;
          if (scenario.startsWith("finish"))
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        return await fn(api, arg!);
      },
    };
    const done = assert.rejects(
      runAttached(config, async () => ({
        attach: async () => handle,
        checkTarget: async () => {},
        close: () => events.push("disconnected"),
      })),
    );
    await started.promise;
    if (scenario === "queued interrupt") process.emit("SIGINT", "SIGINT");
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ["read"]);
    queue.resolve();
    await done;
    assert.deepEqual(
      events,
      scenario === "queued interrupt"
        ? ["read", "submitted", "cleanup", "disconnected"]
        : ["read", "cleanup", "disconnected"],
    );
  });
}

test("reject expired calls and replaced bridges", async () => {
  const config = await settings("attach-observe");
  let consumed = false;
  const url = config.baseURL + "/duel";
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  try {
    const attach = () => {
      consumed = true;
    };
    Object.defineProperties(globalThis, {
      window: { configurable: true, value: { neosDuelAgent: { attach } } },
      location: { configurable: true, value: { href: url } },
    });
    const entry = window.neosDuelAgent;
    assert.equal(takeGrant.call(entry, url, "observe", Date.now() - 1), null);
    Object.defineProperty(window, "neosDuelAgent", { value: { ...entry } });
    assert.equal(takeGrant.call(entry, url, "play", Date.now() + 5000), null);
    assert.equal(consumed, false);
  } finally {
    for (const key of ["window", "location"] as const) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

for (const phase of [
  "attach",
  "target",
  "observe",
  "budget",
  "expired",
] as const) {
  test("attachment cleans up before disconnect during " + phase, async (t) => {
    const events: string[] = [];
    const play =
      phase === "target" || phase === "budget" || phase === "expired";
    const config = await settings(
      play ? "attach-play" : "attach-observe",
      "--llm-provider",
      "codex",
      "--codex-harness-url",
      "http://localhost:8787/decision",
      "--action-timeout-ms",
      "5000",
    );
    let now = 10000;
    t.mock.method(Date, "now", () => now);
    const timeout = t.mock.method(AbortSignal, "timeout");
    t.mock.method(globalThis, "fetch", async () => {
      events.push("provider");
      now += phase === "expired" ? 5000 : 4900;
      return Response.json(fixtureDecision(snapshot));
    });
    const api: DuelAgent = {
      stopped: new Promise(() => {}),
      waitForDecision: async () => snapshot,
      observe() {
        events.push("observe");
        process.emit("SIGTERM", "SIGTERM");
        return snapshot;
      },
      act() {
        throw new Error("unexpected send");
      },
      stop: () => events.push("stop"),
    };
    const listeners = () =>
      ["SIGINT", "SIGTERM"].map((name) => process.listenerCount(name));
    const before = listeners();
    await assert.rejects(
      runAttached(config, async () => ({
        async attach() {
          if (phase === "attach") {
            process.emit("SIGINT", "SIGINT");
            await new Promise<void>((resolve) => setImmediate(resolve));
          }
          events.push("grant");
          return handleFor(api);
        },
        async checkTarget(signal) {
          if (phase === "target") process.emit("SIGTERM", "SIGTERM");
          if (events.includes("provider")) {
            events.push("recheck " + timeout.mock.calls.at(-1)?.arguments[0]);
            throw new Error("target unavailable");
          }
          signal.throwIfAborted();
        },
        close: () => events.push("close"),
      })),
    );
    assert.deepEqual(listeners(), before);
    assert.deepEqual(events, [
      "grant",
      ...(phase === "observe" ? ["observe"] : []),
      ...(phase === "budget" ? ["provider", "recheck 100"] : []),
      ...(phase === "expired" ? ["provider"] : []),
      "stop",
      "close",
    ]);
  });
}

for (const failure of ["stop", "attach", "refusal"]) {
  test("reports a failed " + failure + " without retry", async (t) => {
    const play = failure === "stop";
    const config = play
      ? await stub("--max-steps", "1")
      : await settings("attach-observe", "--action-timeout-ms", "10");
    const events: string[] = [];
    t.mock.method(console, "error", (message: string) => events.push(message));
    const api: DuelAgent = {
      stopped: new Promise(() => {}),
      observe: () => snapshot,
      waitForDecision: async (after = 0) => ({
        ...snapshot,
        requestId: after + 1,
      }),
      act() {
        events.push("submitted");
        return "submitted";
      },
      stop() {
        throw Error("private transport failure");
      },
    };
    const refused = failure === "refusal";
    await assert.rejects(
      runAttached(config, async () => ({
        async attach() {
          events.push("attach");
          if (refused) return null;
          if (play) return handleFor(api);
          await new Promise((resolve) => setTimeout(resolve, 30));
          throw Error("private transport failure");
        },
        async checkTarget() {
          if (!play) events.push("unexpected verification");
        },
        close: () => events.push("close"),
      })),
      refused ? /Attachment refused/ : /Unconfirmed release/,
    );
    const warning =
      "Could not confirm disconnection. Check the duel tab and press Stop if your session is still active.";
    assert.deepEqual(events, [
      "attach",
      ...(play ? ["submitted"] : []),
      ...(refused ? [] : [warning]),
      "close",
    ]);
  });
}
