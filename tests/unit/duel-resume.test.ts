import assert from "node:assert/strict";
import { test } from "node:test";

import { YgoProPacket } from "../../src/api/ocgcore/ocgAdapter/packet.ts";
import type { ygopro } from "../../src/api/ocgcore/protocol.ts";
import { DuelResume } from "../../src/service/duelResume.ts";
import { connectionStore } from "../../src/stores/connectionStore.ts";

test("a recovery offer belongs to one transport failure only", () => {
  for (const mode of ["manual", "automatic"] as const) {
    connectionStore.set("disconnected", "closed", mode);
    assert.equal(connectionStore.recovery, mode);
    connectionStore.set("resuming");
    assert.equal(connectionStore.recovery, undefined);
    connectionStore.set("error", "expired");
    assert.equal(connectionStore.recovery, undefined);
    connectionStore.set("error", "offline", mode);
    connectionStore.set("idle");
    assert.equal(connectionStore.recovery, undefined);
  }
});

function turns(...owners: number[]) {
  return owners.map(
    (player) => new YgoProPacket(3, 1, Uint8Array.of(40, player)),
  );
}

function handshake(received = turns(0), mode = 0) {
  const original = {
    mode,
    selfType: 1,
    players: mode === 2 ? ["A", "B", "C", "D"] : ["A", "B"],
    perspective: 2,
  };
  let uploads = 0;
  let sequence = 0;
  const resume = new DuelResume(original, () => uploads++, "wrong duel");
  const send = (msg: string, fields: object = {}) => {
    const packet = new YgoProPacket(2, 1, Uint8Array.of(++sequence));
    const message = { msg, [msg]: fields } as ygopro.YgoStocMsg;
    const snapshot = resume.accept(packet, message);
    const { recording: accepted, display } = resume.reconcileTurns(
      snapshot,
      received,
      received.length,
    );
    return { packet, accepted, snapshot, display };
  };
  const game = (gameMsg: string, fields: object = {}) =>
    send("stoc_game_msg", { gameMsg, [gameMsg]: fields });
  const seat = () => {
    send("stoc_join_game", { mode });
    send("stoc_type_change", { self_type: 1 });
    send("stoc_hs_player_enter", { pos: 0, name: "A" });
    assert.equal(uploads, 0);
  };
  const verify = () => {
    seat();
    send("stoc_hs_player_enter", { pos: 1, name: "B" });
    send("stoc_hs_player_enter", { pos: 1, name: "B" });
    if (mode === 2) {
      send("stoc_hs_player_enter", { pos: 2, name: "C" });
      send("stoc_hs_player_enter", { pos: 3, name: "D" });
    }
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
  const { verify, game } = handshake(turns(0, 1));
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

test("tag snapshots restore both partners and avoid duplicating received turns", () => {
  const active = [
    [false, true],
    [false, false],
    [true, false],
    [true, true],
  ];
  for (const [i, partners] of active.entries()) {
    const { game, verify, resume } = handshake(turns(0), 2);
    verify();
    game("start", { playerType: 2 });
    for (let n = 0; n <= i; ++n) game("new_turn", { player: n % 2 });
    const phase = game("new_phase", { phase_type: 3 });
    const field = game("reload_field");
    assert.deepEqual(resume.tagPartners, partners);
    assert.equal(field.accepted.length, i + 2);
    assert.deepEqual(field.accepted.slice(-2), [phase.packet, field.packet]);
    const received = turns(0, 1, 0, 1).slice(0, i + 1);
    assert.equal(
      resume.reconcileTurns(field.snapshot, received, 1).recording.length,
      2,
    );
  }
});

test("a tag snapshot wraps from turn three to turn five without dropping turn four", () => {
  const { game, verify, resume } = handshake(turns(0, 1, 0), 2);
  verify();
  game("start", { playerType: 2 });
  const turn = game("new_turn", { player: 0 });
  const phase = game("new_phase", { phase_type: 3 });
  const field = game("reload_field");
  assert.deepEqual(resume.tagPartners, [false, true]);
  assert.deepEqual([...field.accepted[0].exData], [40, 1]);
  assert.deepEqual(field.accepted.slice(1), [
    turn.packet,
    phase.packet,
    field.packet,
  ]);
});

for (const mode of [0, 2]) {
  test(`a queued turn and a full cycle back to the displayed player in mode ${mode}`, () => {
    const { game, verify, resume } = handshake(turns(0), mode);
    verify();
    game("start", { playerType: 2 });
    const turn = game("new_turn", { player: 0 });
    const phase = game("new_phase", { phase_type: 3 });
    const field = game("reload_field");
    const received = mode === 2 ? turns(0, 1, 0, 1) : turns(0, 1);
    const [later] = turns(1);
    const frame = resume.reconcileTurns(
      [...field.snapshot, later],
      received,
      1,
    );
    assert.deepEqual(frame.recording, [
      turn.packet,
      phase.packet,
      field.packet,
      later,
    ]);
    assert.deepEqual(frame.display, [...received.slice(1), ...frame.recording]);
  });
}

test("queued extra turns keep their actual owner without re-recording them", () => {
  const { game, verify, resume } = handshake();
  verify();
  game("start", { playerType: 2 });
  game("new_turn", { player: 0 });
  const phase = game("new_phase", { phase_type: 3 });
  const field = game("reload_field");
  const received = turns(0, 0);
  const frame = resume.reconcileTurns(field.snapshot, received, 1);
  assert.deepEqual(frame.recording, [phase.packet, field.packet]);
  assert.deepEqual(frame.display, [received[1], phase.packet, field.packet]);
});

for (const mode of [0, 1]) {
  test(`a snapshot establishes both opening turns when suspended before turn one in mode ${mode}`, () => {
    const { game, verify, resume } = handshake([], mode);
    verify();
    game("start", { playerType: 2 });
    const first = game("new_turn", { player: 0 });
    const second = game("new_turn", { player: 1 });
    const phase = game("new_phase", { phase_type: 3 });
    const field = game("reload_field");
    const frame = resume.reconcileTurns(field.snapshot, [], 0);
    const expected = [first.packet, second.packet, phase.packet, field.packet];
    assert.deepEqual(frame.recording, expected);
    assert.deepEqual(frame.display, expected);
  });
}

test("tag replay updates names for every recovered turn before the next real turn", () => {
  const { game, verify, resume } = handshake(turns(0), 2);
  verify();
  game("start", { playerType: 2 });
  for (const player of [0, 1, 0]) game("new_turn", { player });
  game("new_phase", { phase_type: 3 });
  const field = game("reload_field");
  const [later] = turns(1);
  const frame = resume.reconcileTurns([...field.snapshot, later], turns(0), 1);
  assert.deepEqual(frame.partners, [
    [false, false],
    [true, false],
  ]);
  assert.equal(frame.recording.at(-1), later);
});

test("recovery holds chat until the field is verified and only releases it to the display", () => {
  const { resume, verify, game, send } = handshake();
  send("stoc_chat", { player: 8, msg: "preparing to join" });
  verify();
  const first = send("stoc_chat", { player: 1, msg: "hello" });
  assert.deepEqual(first.snapshot, []);
  game("start", { playerType: 2 });
  game("new_turn", { player: 0 });
  game("new_phase", { phase_type: 3 });
  const second = send("stoc_chat", { player: 0, msg: "thanks" });
  assert.deepEqual(second.snapshot, []);
  const field = game("reload_field");
  assert.equal(field.accepted.length, 2);
  assert.deepEqual(field.display, [
    first.packet,
    second.packet,
    ...field.accepted,
  ]);
  assert.deepEqual(
    resume.reconcileTurns(field.snapshot, turns(0), 1).display,
    field.accepted,
  );
});
