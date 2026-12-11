import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  forgetFailure,
  rememberFailure,
  reportLifetime,
  savedFailures,
  type SavedFailure,
} from "../../src/infra/diagnostics/outbox.ts";

test("only recent allowlisted fatal events survive a redirect", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
  try {
    const entry: SavedFailure = {
      id: randomUUID(),
      release: "neos-" + randomUUID(),
      created: Date.now(),
      data: {
        seq: 7,
        route: "duel",
        event: "render_error",
        error_kind: "TypeError",
        turn: 1,
        phase: "MAIN1",
      },
    };
    rememberFailure(entry);
    const key = [...values.keys()][0];
    values.set(
      key,
      JSON.stringify([
        entry,
        { ...entry, created: Date.now() - reportLifetime },
        { ...entry, data: { ...entry.data, message: "free text" } },
        { ...entry, data: { ...entry.data, error_kind: "free text" } },
        { ...entry, release: "unregistered free text" },
      ]),
    );
    assert.deepEqual(savedFailures(), [entry]);
    assert.deepEqual(JSON.parse(values.get(key)!), [entry]);
    forgetFailure(entry.id, entry.data);
    assert.deepEqual(savedFailures(), []);
    assert.equal(values.size, 0);
    rememberFailure(entry);
    t.mock.timers.tick(reportLifetime);
    assert.equal(values.size, 0);
  } finally {
    if (original) Object.defineProperty(globalThis, "sessionStorage", original);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});
