import assert from "node:assert/strict";
import { test } from "node:test";

import {
  waitingDeckAction,
  waitingDeckKey,
} from "../../src/service/room/deckSync.ts";

const deck = { deckName: "Blue", main: [1, 2], extra: [3], side: [4] };

test("a waiting deck key includes the seat, name and all three zones", () => {
  const key = waitingDeckKey(0, deck);
  assert.equal(key, waitingDeckKey(0, { ...deck }));
  assert.notEqual(key, waitingDeckKey(1, deck));
  assert.notEqual(key, waitingDeckKey(0, { ...deck, deckName: "Renamed" }));
  assert.notEqual(key, waitingDeckKey(0, { ...deck, main: [2, 1] }));
  assert.notEqual(waitingDeckKey(0, deck), waitingDeckKey(0, { ...deck, extra: [] }));
  assert.notEqual(waitingDeckKey(0, deck), waitingDeckKey(0, { ...deck, side: [] }));
});

test("a not-ready seat uploads only a deck that differs from its last upload", () => {
  const current = waitingDeckKey(0, deck);
  assert.equal(
    waitingDeckAction({ uploaded: current, current, ready: false, notReady: true }),
    "idle",
  );
  assert.equal(
    waitingDeckAction({ uploaded: undefined, current, ready: false, notReady: true }),
    "upload",
  );
  assert.equal(
    waitingDeckAction({
      uploaded: waitingDeckKey(0, { ...deck, main: [1] }),
      current,
      ready: false,
      notReady: true,
    }),
    "upload",
  );
});

test("a changed deck withdraws readiness before it uploads again", () => {
  const current = waitingDeckKey(0, deck);
  const uploaded = waitingDeckKey(0, { ...deck, deckName: "Old" });
  assert.equal(
    waitingDeckAction({ uploaded, current, ready: true, notReady: false }),
    "cancel-ready",
  );
  assert.equal(
    waitingDeckAction({ uploaded: current, current, ready: true, notReady: false }),
    "idle",
  );
  // The server may report NO_READY before we know of a successful upload.
  assert.equal(
    waitingDeckAction({ uploaded: undefined, current, ready: true, notReady: false }),
    "idle",
  );
  assert.equal(
    waitingDeckAction({ uploaded, current, ready: false, notReady: false }),
    "idle",
  );
});
