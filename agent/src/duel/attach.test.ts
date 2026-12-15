import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";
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
  test("attached client waits for " + scenario, async (t) => {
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
    const handle = {
      async evaluate<A, R>(fn: (api: DuelAgent, arg: A) => R, arg: A) {
        if (arg && typeof arg === "object" && "answer" in arg) {
          started();
          await queued;
          if (scenario.startsWith("phase"))
            await new Promise<void>((resolve) => setImmediate(resolve));
        }
        return fn(api, arg);
      },
    };
    const page = {
      url: () => config.baseURL + "/duel",
      evaluateHandle: async () => handle,
    };
    t.mock.method(chromium, "connectOverCDP", async () => ({
      contexts: () => [{ pages: () => [page] }],
      close: async () => events.push("disconnected"),
    }));
    const done = assert.rejects(runAttached(config));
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

test("expired browser evaluation cannot consume a pending grant", async (t) => {
  const config = await loadAgentConfig([
    "attach-observe",
    "--base-url",
    "http://localhost:5173",
    "--cdp-port",
    "9222",
  ]);
  let consumed = false;
  const url = config.baseURL + "/duel";
  const page = {
    url: () => url,
    async evaluateHandle<T extends { expiresAt: number }>(
      fn: (arg: T) => unknown,
      arg: T,
    ) {
      t.mock.method(Date, "now", () => arg.expiresAt + 1);
      return fn(arg);
    },
  };
  t.mock.method(chromium, "connectOverCDP", async () => ({
    contexts: () => [{ pages: () => [page] }],
    close: async () => {},
  }));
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
    await assert.rejects(runAttached(config), /Expired or changed target/);
    assert.equal(consumed, false);
  } finally {
    for (const key of ["window", "location"] as const) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
