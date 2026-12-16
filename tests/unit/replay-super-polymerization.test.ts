import assert from "node:assert/strict";
import { test } from "node:test";
import { YGOProMsgSelectChain, YGOProMsgSelectOption } from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, ReplayHeader } from "ygopro-yrp-encode";

import { retryFusionScripts } from "../../src/api/ocgcore/replayScriptHistory.ts";

const header = Object.assign(new ReplayHeader(), { id: REPLAY_ID_YRP2 });
const path = "./script/c48130397.lua";
const current = "Duel.GetFusionMaterial(tp):Filter(Card.IsOnField,nil)";
const scripts = (name: string) => (name === path ? current : null);

function packet(request: YGOProMsgSelectChain | YGOProMsgSelectOption) {
  const bytes = request.toPayload();
  return { type: bytes[0], payload: bytes.slice(1) };
}

function chain(player: number, ...codes: number[]) {
  const request = new YGOProMsgSelectChain();
  request.player = player;
  request.count = codes.length;
  request.chains = codes.map((code, sequence) => ({
    code,
    controller: player,
    sequence,
    location: sequence === 2 ? 4 : 2,
    subsequence: 1,
    desc: 0,
    edesc: 0,
    forced: 0,
  }));
  return packet(request);
}

function rejection(player = 0, spell = 48130398, ra = 101307030) {
  const opponent = 1 - player;
  const option = new YGOProMsgSelectOption();
  option.player = opponent;
  option.options = [1145589521, 1145589522, 1145589523];
  option.count = option.options.length;
  const prompts = [
    chain(player, spell, 23434538, ra),
    chain(opponent, 97268402, 101307067),
    packet(option),
  ];
  const inputs = [
    Uint8Array.of(9, 1, 0, 0, 0).subarray(1),
    Uint8Array.of(1, 0),
    Uint8Array.of(opponent, 4, 2),
  ];
  return { prompts, inputs };
}

test("a shifted Ra discard and zone retry only this import's activation check", async (t) => {
  // The real archive digest is checked by the lobby comparison.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (algorithm: string, bytes: Uint8Array) => {
      assert.equal(algorithm, "SHA-256");
      assert.equal(new TextDecoder().decode(bytes), current);
      return Uint8Array.from(
        Buffer.from(
          "049688b28f18eee0381c1fff4eb12be2585bc0240a81789012a222c8c747dce0",
          "hex",
        ),
      ).buffer;
    },
  );
  for (const [player, spell, ra] of [
    [0, 48130398, 101307030],
    [1, 48130397, 10000100],
    [0, 48130397, 10000101],
  ]) {
    const { prompts, inputs } = rejection(player, spell, ra);
    const original = structuredClone(inputs);
    const read = await retryFusionScripts(scripts, header, prompts, inputs);
    assert.equal(
      read(path),
      "Duel.GetFusionMaterial(tp):Filter(c48130397.filter3,nil,e)",
    );
    assert.equal(read("./script/c71599345.lua"), null);
    assert.equal(scripts(path), current);
    assert.deepEqual(inputs, original);
  }
});

test("unrelated choices, seats and malformed responses do not request the script", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const { prompts, inputs } = rejection();
  const [start, reply, option] = prompts;
  const [choice, discard, zone] = inputs;
  for (const requests of [
    [reply, option],
    [start, option, reply],
    [start, rejection(1).prompts[1], option],
    [start, reply, rejection(1).prompts[2]],
    rejection(0, 48130398, 97268402).prompts,
    rejection(0, 97268402).prompts,
    [chain(0, 23434538, 48130398, 101307030), reply, option],
  ]) {
    assert.equal(
      await retryFusionScripts(unexpected, header, requests, inputs),
      unexpected,
    );
  }
  for (const answers of [
    [choice, discard],
    [discard, discard, zone],
    [Uint8Array.of(1, 1, 0, 0), discard, zone],
    [choice, choice, zone],
    [choice, discard, Uint8Array.of(0, 4, 2)],
    [choice, discard, Uint8Array.of(1, 8, 2)],
    [choice, discard, Uint8Array.of(1, 4, 5)],
    [choice, discard, choice],
  ]) {
    assert.equal(
      await retryFusionScripts(unexpected, header, prompts, answers),
      unexpected,
    );
  }
  assert.equal(
    await retryFusionScripts(unexpected, null, prompts, inputs),
    unexpected,
  );
});

test("unknown and missing Super Polymerization scripts stay unchanged", async () => {
  const { prompts, inputs } = rejection();
  for (const read of [scripts, () => null]) {
    assert.equal(await retryFusionScripts(read, header, prompts, inputs), read);
  }
});
