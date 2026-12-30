import assert from "node:assert/strict";
import test from "node:test";
import { silentPresentation } from "../../src/container/presentation.ts";
import { allowsAgent } from "../../src/container/sessionSource.ts";
import { counts, paired, standard } from "../../src/service/room/pair.ts";
import { ActiveActionProcess } from "../../src/stores/activeActionProcess.ts";
import { DuelChoice } from "../../src/stores/duelChoice.ts";
import { DuelScope } from "../../src/stores/duelDialogs.ts";

test("both standard rosters, roles and rules must agree before an upload", () => {
  const rules = {
    mode: 0,
    rule: 0,
    duel_rule: 5,
    lflist: 123,
    no_check_deck: false,
    no_shuffle_deck: false,
    start_lp: 8000,
    start_hand: 5,
    draw_count: 1,
    time_limit: 240,
  };
  const names = ["A", "B"];
  const host = {
    rules,
    joined: true,
    confirmedSingleSeat: 0,
    isHost: true,
    players: names.map((name) => ({ name })),
  };
  const guest = { ...host, confirmedSingleSeat: 1, isHost: false };
  assert.ok(paired(host, guest, names));
  for (const change of [
    { joined: false },
    { confirmedSingleSeat: 0 },
    { isHost: true },
    { players: [{ name: "A" }] },
    { players: [{ name: "A" }, { name: "X" }] },
    { rules: { ...rules, lflist: 456 } },
  ])
    assert.equal(paired(host, { ...guest, ...change }, names), false);
  for (const change of [
    { mode: 1 },
    { no_shuffle_deck: true },
    { no_check_deck: true },
    { time_limit: -1 },
  ])
    assert.equal(standard({ ...rules, ...change }), false);
  for (const source of [
    "harness-host",
    "harness-opponent",
    "custom",
    "athletic",
    "entertain",
    "watch",
    "replay",
  ])
    assert.equal(allowsAgent(source), false);
  assert.deepEqual(counts([9, 5, 9]), [
    { code: 5, count: 1 },
    { code: 9, count: 2 },
  ]);
});
test("reset, submission, waits and events are isolated by seat", async () => {
  const a = new DuelScope(),
    b = new DuelScope();
  const actions: string[] = [];
  for (const [name, scope] of [
    ["A", a],
    ["B", b],
  ] as const)
    scope.events.onDuelAction((event) => actions.push(name + event.stage));
  const open = (scope: DuelScope) =>
    new DuelChoice<number>(() => {}, scope).open({
      kind: "option",
      respond: () => true,
    })!;
  const x = open(a),
    y = open(b);
  b.reset("result");
  assert.equal(await y.result, undefined);
  assert.equal(y.submit(1, "agent"), false);
  assert.equal(x.current(), true);
  assert.equal(a.version, 1);
  assert.ok(open(b).submit(2, "agent"));
  assert.deepEqual(actions, ["Bsubmit"]);
  assert.ok(x.submit(1));
  assert.equal(await x.answer, 1);
  assert.deepEqual(actions, ["Bsubmit", "Asubmit"]);
});
test("phase legality reads the owner at listing and submission, including on send failure", () => {
  for (const source of ["human", "agent"] as const) {
    const process = new ActiveActionProcess<number>();
    let phase = "battle",
      calls = 0;
    const id = process.open(
      { actions: [], source: "idle", phases: { battle: 6, end: 7 } },
      {
        currentPhase: () => phase,
        eligible: () => true,
        send: () => ++calls > 1,
        clear() {},
        chooseCard: async () => undefined,
        chooseEffect: async () => undefined,
      },
    );
    assert.deepEqual(process.phases(), ["end"]);
    phase = "end";
    assert.equal(process.submitPhase(id, "end", undefined, source), false);
    assert.equal(calls, 0);
    assert.equal(process.submitPhase(id, "battle", undefined, source), false);
    assert.equal(process.submitPhase(id, "battle", undefined, source), true);
    assert.equal(process.submitPhase(id, "battle", undefined, source), false);
    assert.equal(calls, 2);
  }
});

test("a silent seat skips UI work but commits covered cards unless cancelled", async () => {
  const abort = new AbortController();
  let updates = 0;
  const commit = () => {
    updates++;
  };
  await silentPresentation.run(() => assert.fail("started a UI effect"));
  const shuffled = silentPresentation.shuffleHand("card", abort.signal, commit);
  assert.equal(updates, 1);
  await shuffled;
  abort.abort();
  await silentPresentation.shuffleHand("card", abort.signal, commit);
  assert.equal(updates, 1);
});
