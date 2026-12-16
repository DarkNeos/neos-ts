import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  YGOProMsgSelectCard,
  YGOProMsgSelectPlace,
  YGOProMsgSelectPosition,
  YGOProMsgSortCard,
} from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, ReplayHeader } from "ygopro-yrp-encode";

import { retryShaddollFusion } from "../../src/api/ocgcore/replayScriptHistory.ts";

const path = "./script/c94977269.lua";
const current = "aux.AddFusionProcShaddoll(c,ATTRIBUTE_DARK)";
const header = Object.assign(new ReplayHeader(), { id: REPLAY_ID_YRP2 });
const responses = [
  Uint8Array.of(1, 0),
  Uint8Array.of(1, 0),
  Uint8Array.of(1, 4),
  Uint8Array.of(255, 255, 255, 255),
];

function packet(message: { toPayload(): Uint8Array }) {
  const raw = message.toPayload();
  return { type: raw[0], payload: raw.slice(1) };
}

function selection(location: number, ...codes: number[]) {
  const request = new YGOProMsgSelectCard();
  request.min = request.max = request.player = 1;
  request.count = codes.length;
  request.cards = codes.map((code, sequence) => ({
    code,
    controller: 1,
    location,
    sequence,
    subsequence: 8,
  }));
  return packet(request);
}

function prompts(code = 94977270) {
  const place = new YGOProMsgSelectPlace();
  place.player = place.count = 1;
  const position = new YGOProMsgSelectPosition();
  position.player = 1;
  position.code = code;
  position.positions = 5;
  return [
    selection(64, code, 32467459),
    selection(16, 32467459, 4939890, 30328508, 97518132, 3717252),
    packet(place),
    packet(position),
  ];
}

function knownScript(t: TestContext) {
  // Exercise the exact registration without bundling the upstream card.
  // The lobby comparison uses the real script and unmocked digest.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (name: string, bytes: Uint8Array) => {
      assert.equal(name, "SHA-256");
      assert.equal(new TextDecoder().decode(bytes), current);
      return Uint8Array.from(
        Buffer.from(
          "0f7307ad238dcbcc5fc98e81a0e8d3bd2dc52c093af021fa2c77cc7ffa482a20",
          "hex",
        ),
      ).buffer;
    },
  );
  return (file: string) => (file === path ? current : "unchanged");
}

test("a rejected Winda position can follow two recorded material choices", async (t) => {
  const scripts = knownScript(t);
  const original = structuredClone(responses);
  for (const code of [94977269, 94977270]) {
    const read = await retryShaddollFusion(
      scripts,
      header,
      prompts(code),
      responses,
    );
    assert.match(
      String(read(path)),
      /^aux\.AddFusionProcFun2\(c,.*IsFusionSetCard\(0x9d\).*FShaddollFilter2\(mc,ATTRIBUTE_DARK\)/,
    );
    assert.equal(read("./script/c572850.lua"), "unchanged");
  }
  assert.equal(scripts(path), current);
  assert.deepEqual(responses, original);
});

test("the shifted partner choice may be rejected at sort or place", async (t) => {
  const scripts = knownScript(t);
  const sort = new YGOProMsgSortCard();
  sort.player = 1;
  const [fusion, material, place] = prompts(94977269);
  for (const last of [packet(sort), place]) {
    const read = await retryShaddollFusion(
      scripts,
      header,
      [fusion, material, last],
      responses.slice(0, 3),
    );
    assert.notEqual(read, scripts);
  }
});

test("unrelated rejections and unknown revisions keep their original reader", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const [fusion, material, place, position] = prompts();
  const otherPlayer = prompts()[1];
  otherPlayer.payload[0] = 0;
  for (const requests of [
    prompts(32467459),
    [selection(16, 94977270), material, place, position],
    [fusion, otherPlayer, place, position],
    [fusion, material, place, prompts(94977269)[3]],
    [fusion, material, position],
    [material, place, position],
  ])
    assert.equal(
      await retryShaddollFusion(unexpected, header, requests, responses),
      unexpected,
    );
  for (const inputs of [
    [responses[0], Uint8Array.of(1, 1), responses[2], responses[3]],
    [responses[0], responses[1], Uint8Array.of(1, 4, 5), responses[3]],
    [responses[0], responses[1], Uint8Array.of(1, 5), responses[3]],
    [],
  ])
    assert.equal(
      await retryShaddollFusion(unexpected, header, prompts(), inputs),
      unexpected,
    );
  assert.equal(
    await retryShaddollFusion(unexpected, null, prompts(), responses),
    unexpected,
  );
  for (const read of [() => current, () => null]) {
    assert.equal(
      await retryShaddollFusion(read, header, prompts(), responses),
      read,
    );
  }
});
