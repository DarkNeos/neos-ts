import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { createTourPreference } from "../../src/ui/Shared/Tour/firstVisit.ts";

function storage(
  t: TestContext,
  name: "localStorage" | "sessionStorage",
  blocked = false,
) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, name, {
    configurable: true,
    get() {
      if (blocked) throw new DOMException("Denied", "SecurityError");
      return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      };
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
  return values;
}

test("each guide remembers its own visit and pending tabs see it", (t) => {
  const local = storage(t, "localStorage");
  const session = storage(t, "sessionStorage");
  const lobby = createTourPreference("lobby");
  const editor = createTourPreference("editor");
  const otherTab = createTourPreference("lobby");
  assert.equal(otherTab.hasSeen(), false);
  lobby.remember();
  assert.equal(otherTab.hasSeen(), true);
  assert.equal(editor.hasSeen(), false);
  assert.deepEqual([...local], [["lobby", "1"]]);
  assert.equal(session.size, 0);
});

test("when persistent storage is denied, the same tab remembers after reload", (t) => {
  storage(t, "localStorage", true);
  const session = storage(t, "sessionStorage");
  createTourPreference("lobby").remember();
  assert.equal(session.get("lobby"), "1");
  assert.equal(createTourPreference("lobby").hasSeen(), true);
  assert.equal(createTourPreference("editor").hasSeen(), false);
});

test("when both stores are denied only this document remembers the guide", (t) => {
  storage(t, "localStorage", true);
  storage(t, "sessionStorage", true);
  const lobby = createTourPreference("lobby");
  assert.equal(lobby.hasSeen(), false);
  lobby.remember();
  assert.equal(lobby.hasSeen(), true);
  assert.equal(createTourPreference("lobby").hasSeen(), false);
});
