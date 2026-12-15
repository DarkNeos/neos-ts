import assert from "node:assert/strict";
import { test } from "node:test";

import { YgoProPacket } from "../../src/api/ocgcore/ocgAdapter/packet.ts";
import type { ygopro } from "../../src/api/ocgcore/protocol.ts";
import { DuelResume } from "../../src/service/duelResume.ts";

function handshake(currentPlayer = 0) {
  const original = {
    mode: 0,
    selfType: 1,
    players: ["A", "B"],
    perspective: 2,
  };
  let uploads = 0;
  let sequence = 0;
  const resume = new DuelResume(original, () => uploads++, "wrong duel");
  const send = (msg: string, fields: object = {}) => {
    const packet = new YgoProPacket(2, 1, Uint8Array.of(++sequence));
    const message = { msg, [msg]: fields } as ygopro.YgoStocMsg;
    const accepted = resume.withoutRepeatedTurn(
      resume.accept(packet, message),
      currentPlayer,
    );
    return { packet, accepted };
  };
  const game = (gameMsg: string, fields: object = {}) =>
    send("stoc_game_msg", { gameMsg, [gameMsg]: fields });
  const seat = () => {
    send("stoc_join_game", { mode: 0 });
    send("stoc_type_change", { self_type: 1 });
    send("stoc_hs_player_enter", { pos: 0, name: "A" });
    assert.equal(uploads, 0);
  };
  const verify = () => {
    seat();
    send("stoc_hs_player_enter", { pos: 1, name: "B" });
    send("stoc_hs_player_enter", { pos: 1, name: "B" });
    assert.equal(uploads, 1);
    send("stoc_duel_start");
  };
  return { resume, send, game, seat, verify, uploads: () => uploads };
}

for (const player of [0, 1]) {
  test(
    "a field refresh records only a changed turn owner (player " + player + ")",
    () => {
      const { resume, game, verify } = handshake();
      verify();
      assert.deepEqual(game("start", { playerType: 2 }).accepted, []);
      const turn = game("new_turn", { player });
      const phase = game("new_phase", { phase_type: 3 });
      assert.deepEqual(turn.accepted, []);
      assert.deepEqual(phase.accepted, []);
      assert.equal(resume.restored, false);
      const field = game("reload_field");
      assert.equal(resume.restored, true);
      assert.deepEqual(
        field.accepted,
        player
          ? [turn.packet, phase.packet, field.packet]
          : [phase.packet, field.packet],
      );
      assert.equal(field.accepted.at(-1), field.packet);
    },
  );
}

test("a changed roster, wrong seat or premature start cannot receive a deck", () => {
  const first = handshake();
  first.seat();
  assert.throws(
    () => first.send("stoc_hs_player_enter", { pos: 1, name: "C" }),
    /wrong duel/,
  );
  assert.equal(first.uploads(), 0);
  const second = handshake();
  second.send("stoc_join_game", { mode: 0 });
  assert.throws(
    () => second.send("stoc_type_change", { self_type: 2 }),
    /wrong duel/,
  );
  assert.equal(second.uploads(), 0);
  const third = handshake();
  third.seat();
  assert.throws(() => third.game("start", { playerType: 2 }), /wrong duel/);
  assert.equal(third.uploads(), 0);
});

test("a lobby, expired match or different perspective never unlocks the board", () => {
  for (const invalid of [
    (h: ReturnType<typeof handshake>) => h.send("stoc_error_msg"),
    (h: ReturnType<typeof handshake>) => h.send("stoc_select_hand"),
    (h: ReturnType<typeof handshake>) => h.game("start", { playerType: 1 }),
    (h: ReturnType<typeof handshake>) => h.game("reload_field"),
    (h: ReturnType<typeof handshake>) => h.game("select_idle_cmd"),
  ]) {
    const h = handshake();
    h.verify();
    assert.throws(() => invalid(h), /wrong duel/);
    assert.equal(h.resume.restored, false);
  }
});

test("the two turn markers of a second-player snapshot do not advance turn 2", () => {
  const { verify, game } = handshake(1);
  verify();
  game("start", { playerType: 2 });
  game("new_turn", { player: 0 });
  game("new_turn", { player: 1 });
  const phase = game("new_phase", { phase_type: 3 });
  const field = game("reload_field");
  assert.deepEqual(field.accepted, [phase.packet, field.packet]);
});

test("spectators can arrive before or after the original seats", () => {
  const { send, uploads, game, resume } = handshake();
  send("stoc_join_game", { mode: 0 });
  send("stoc_type_change", { self_type: 1 });
  send("stoc_hs_player_enter", { pos: 7, name: "Watcher" });
  send("stoc_hs_player_enter", { pos: 0, name: "A" });
  assert.equal(uploads(), 0);
  send("stoc_hs_player_enter", { pos: 1, name: "B" });
  send("stoc_hs_player_enter", { pos: 7, name: "Another watcher" });
  assert.equal(uploads(), 1);
  game("start", { playerType: 2 });
  game("new_turn", { player: 0 });
  game("new_phase", { phase_type: 3 });
  game("reload_field");
  assert.equal(resume.restored, true);
});

test("a snapshot must include the current turn and phase before unlocking", () => {
  for (const missing of ["new_turn", "new_phase"]) {
    const { game, verify, resume } = handshake();
    verify();
    game("start", { playerType: 2 });
    assert.throws(() => {
      if (missing !== "new_turn") game("new_turn", { player: 0 });
      if (missing !== "new_phase") game("new_phase", { phase_type: 3 });
      game("reload_field");
    }, /wrong duel/);
    assert.equal(resume.restored, false);
  }
});

test("a phase preceding the final turn marker cannot unlock the board", () => {
  const { game, verify, resume } = handshake();
  verify();
  game("start", { playerType: 2 });
  game("new_turn", { player: 0 });
  game("new_phase", { phase_type: 3 });
  game("new_turn", { player: 1 });
  assert.throws(() => game("reload_field"), /wrong duel/);
  assert.equal(resume.restored, false);
});

test("the adapter's UNKNOWN phase cannot unlock the board", () => {
  const { game, verify, resume } = handshake();
  verify();
  game("start", { playerType: 2 });
  game("new_turn", { player: 1 });
  assert.throws(() => game("new_phase", { phase_type: 0 }), /wrong duel/);
  assert.equal(resume.restored, false);
});
