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

for (const scenario of [
  "queued interrupt",
  "early revocation",
  "phase before rejection",
  "phase before lost receipt",
] as const) {
  test("attached client waits for " + scenario, async () => {
    const config = await loadAgentConfig([
      "attach-play",
      "--cdp-port",
      "9222",
      "--base-url",
      "http://localhost:5173",
      "--llm-provider",
      "stub",
      "--action-timeout-ms",
      "5000",
    ]);
    const events: string[] = [];
    let release!: () => void;
    const queued = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started!: () => void;
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    const api: DuelAgent = {
      observe: () => snapshot,
      stopped: queued.then(() =>
        scenario === "early revocation"
          ? "unsupported"
          : scenario.startsWith("phase")
          ? "phase-changed"
          : "stopped",
      ),
      waitForDecision: async () => {
        events.push("read");
        if (scenario === "early revocation") {
          started();
          return null;
        }
        return snapshot;
      },
      act: () => {
        if (scenario === "phase before rejection") return "rejected";
        if (scenario === "phase before lost receipt") throw new Error("lost");
        events.push("submitted");
        return "submitted";
      },
      stop: () => {
        events.push("cleanup");
      },
    };
    const handle: GrantHandle = {
      async evaluate(fn, arg) {
        if (arg && typeof arg === "object" && "answer" in arg) {
          started();
          await queued;
          if (scenario.startsWith("phase"))
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        return await fn(api, arg!);
      },
    };
    const done = assert.rejects(
      runAttached(config, async () => ({
        attach: async () => handle,
        checkTarget: async () => {},
        close: () => {
          events.push("disconnected");
        },
      })),
    );
    await pending;
    if (scenario === "queued interrupt") process.emit("SIGINT", "SIGINT");
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ["read"]);
    release();
    await done;
    assert.deepEqual(
      events,
      scenario === "queued interrupt"
        ? ["read", "submitted", "cleanup", "disconnected"]
        : ["read", "cleanup", "disconnected"],
    );
  });
}

test("an expired evaluation or a replaced bridge cannot start a session", async () => {
  const config = await loadAgentConfig([
    "attach-observe",
    "--base-url",
    "http://localhost:5173",
    "--cdp-port",
    "9222",
  ]);
  let consumed = false;
  const url = config.baseURL + "/duel";
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  try {
    Object.defineProperties(globalThis, {
      window: {
        configurable: true,
        value: {
          neosDuelAgent: {
            attach: () => {
              consumed = true;
            },
          },
        },
      },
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
    const config = await loadAgentConfig([
      play ? "attach-play" : "attach-observe",
      "--cdp-port",
      "9222",
      "--base-url",
      "http://localhost:5173",
      "--llm-provider",
      "codex",
      "--codex-harness-url",
      "http://localhost:8787/decision",
      "--action-timeout-ms",
      "5000",
    ]);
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
      stop() {
        events.push("stop");
      },
    };
    const handle: GrantHandle = {
      async evaluate(fn, arg) {
        return await fn(api, arg!);
      },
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
          return handle;
        },
        async checkTarget(signal) {
          if (phase === "target") process.emit("SIGTERM", "SIGTERM");
          if (events.includes("provider")) {
            events.push("recheck " + timeout.mock.calls.at(-1)?.arguments[0]);
            throw new Error("target unavailable");
          }
          signal.throwIfAborted();
        },
        close() {
          events.push("close");
        },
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

test("a lost stop receipt at the step limit requires manual verification", async (t) => {
  const config = await loadAgentConfig([
    "attach-play",
    "--cdp-port",
    "9222",
    "--base-url",
    "http://localhost:5173",
    "--llm-provider",
    "stub",
    "--max-steps",
    "1",
  ]);
  const events: string[] = [];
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
      throw new Error("private transport failure");
    },
  };
  const handle: GrantHandle = {
    async evaluate(fn, arg) {
      return await fn(api, arg!);
    },
  };
  t.mock.method(console, "error", (message: string) => events.push(message));
  await assert.rejects(
    runAttached(config, async () => ({
      attach: async () => handle,
      checkTarget: async () => {},
      close: () => {
        events.push("close");
      },
    })),
    /Unconfirmed release/,
  );
  assert.deepEqual(events, [
    "submitted",
    "Could not confirm disconnection. Check the duel tab and press Stop if your session is still active.",
    "close",
  ]);
});

test("a lost attachment receipt warns the player without attempting a second grant", async (t) => {
  const config = await loadAgentConfig([
    "attach-observe",
    "--cdp-port",
    "9222",
    "--base-url",
    "http://localhost:5173",
    "--action-timeout-ms",
    "10",
  ]);
  const events: string[] = [];
  t.mock.method(console, "error", (message: string) => events.push(message));
  await assert.rejects(
    runAttached(config, async () => ({
      async attach() {
        events.push("consumed");
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
        throw new Error("private transport failure");
      },
      checkTarget: async () => {
        events.push("unexpected verification");
      },
      close: () => {
        events.push("close");
      },
    })),
    /Unconfirmed release/,
  );
  assert.deepEqual(events, [
    "consumed",
    "Could not confirm disconnection. Check the duel tab and press Stop if your session is still active.",
    "close",
  ]);
});

test("an explicit refusal does not tell the user to stop another controller", async (t) => {
  const config = await loadAgentConfig([
    "attach-observe",
    "--cdp-port",
    "9222",
    "--base-url",
    "http://localhost:5173",
  ]);
  const error = t.mock.method(console, "error", () => {});
  await assert.rejects(
    runAttached(config, async () => ({
      attach: async () => null,
      checkTarget: async () => {},
      close: () => {},
    })),
    /Attachment refused/,
  );
  assert.equal(error.mock.callCount(), 0);
});
