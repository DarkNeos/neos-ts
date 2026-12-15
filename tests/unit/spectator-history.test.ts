import assert from "node:assert/strict";
import { test } from "node:test";

import { YgoProPacket } from "../../src/api/ocgcore/ocgAdapter/packet.ts";
import {
  MSG_DRAW,
  MSG_NEW_PHASE,
  MSG_START,
  MSG_WIN,
  STOC_CHAT,
  STOC_GAME_MSG,
} from "../../src/api/ocgcore/ocgAdapter/protoDecl.ts";
import { SpectatorHistory } from "../../src/service/spectatorHistory.ts";
import { connectionStore } from "../../src/stores/connectionStore.ts";

test("a burst ending before the next render still invalidates the previous card layout once", () => {
  const before = connectionStore.layoutRevision;
  connectionStore.setCatchingUp(true);
  connectionStore.setCatchingUp(true);
  connectionStore.setCatchingUp(false);
  connectionStore.setCatchingUp(false);
  assert.equal(connectionStore.catchingUp, false);
  assert.equal(connectionStore.layoutRevision, before + 1);
});

const game = (id: number) =>
  new YgoProPacket(2, STOC_GAME_MSG, Uint8Array.of(id));
const unexpectedClose = () => assert.fail("closed an unrelated result");

test("the opening delay collects history across frames, even with identical draws and trailing chat", () => {
  const history = new SpectatorHistory();
  const start = game(MSG_START);
  history.received(start);
  assert.equal(history.before(start, unexpectedClose), false);
  const first = game(MSG_DRAW);
  const second = game(MSG_DRAW);
  history.received(first);
  history.received(second);
  history.received(new YgoProPacket(2, STOC_CHAT, Uint8Array.of(MSG_START)));
  assert.equal(history.after(start), true);
  assert.equal(history.before(first, unexpectedClose), true);
  assert.equal(history.after(first), true);
  assert.equal(history.before(second, unexpectedClose), true);
  assert.equal(history.after(second), false);

  const live = game(MSG_NEW_PHASE);
  history.received(live);
  assert.equal(history.before(live, unexpectedClose), false);
  assert.equal(history.after(live), false);
});

test("a later burst can put the board a full phase behind again", () => {
  const history = new SpectatorHistory();
  const start = game(MSG_START);
  history.received(start);
  history.before(start, unexpectedClose);
  assert.equal(history.after(start), false);
  const burst = [game(MSG_NEW_PHASE), game(MSG_DRAW), game(MSG_NEW_PHASE)];
  for (const packet of burst) history.received(packet);
  for (const packet of burst) {
    assert.equal(history.before(packet, unexpectedClose), true);
    assert.equal(history.after(packet), packet !== burst.at(-1));
  }
});

test("a queued start skips only the older result, even in a single frame", () => {
  const history = new SpectatorHistory();
  const burst = [
    game(MSG_START),
    game(MSG_WIN),
    game(MSG_START),
    game(MSG_WIN),
  ];
  for (const packet of burst) history.received(packet);
  assert.deepEqual(
    burst.map((packet) => {
      const skip = history.before(packet, unexpectedClose);
      history.after(packet);
      return skip;
    }),
    [false, true, true, false],
  );
  history.received(game(MSG_START));
});

test("only the same connection's next game closes a pending spectator result", () => {
  const history = new SpectatorHistory();
  const win = game(MSG_WIN);
  history.received(win);
  let closed = 0;
  assert.equal(
    history.before(win, () => closed++),
    false,
  );
  new SpectatorHistory().received(game(MSG_START));
  assert.equal(closed, 0);
  history.received(game(MSG_START));
  history.received(game(MSG_START));
  assert.equal(closed, 1);
});
