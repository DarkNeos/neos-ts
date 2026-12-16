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

function knownScript(
  t: TestContext,
  filePath = path,
  script = current,
  hash = "0f7307ad238dcbcc5fc98e81a0e8d3bd2dc52c093af021fa2c77cc7ffa482a20",
) {
  // Exercise the exact registration without bundling the upstream card.
  // The lobby comparison uses the real script and unmocked digest.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (name: string, bytes: Uint8Array) => {
      assert.equal(name, "SHA-256");
      assert.equal(new TextDecoder().decode(bytes), script);
      return Uint8Array.from(Buffer.from(hash, "hex")).buffer;
    },
  );
  return (file: string) => (file === filePath ? script : "unchanged");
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

const apkallone = "./script/c50907446.lua";
const registration = `local e1=Effect.CreateEffect(c)
e1:SetOperation(c50907446.FShaddollOperation)
c:RegisterEffect(e1)
local e2=Effect.CreateEffect(c)`;
const undoInputs = [
  Uint8Array.of(1, 1),
  Uint8Array.of(1, 2),
  Uint8Array.of(1, 2),
];

function undoPrompts() {
  return [
    selection(64, 94977269, 50907446),
    selection(16, 32467459, 3717252, 51023024),
    selection(16, 32467459, 3717252),
  ];
}

test("Apkallone can unselect the first material after the last partner", async (t) => {
  const scripts = knownScript(
    t,
    apkallone,
    registration,
    "e83dd5d6ca89c67a676c327ca44d7c5acde51f6726140a004d81cc73d6e01311",
  );
  const original = structuredClone(undoInputs);
  const read = await retryShaddollFusion(
    scripts,
    header,
    [prompts()[2], ...undoPrompts()],
    [Uint8Array.of(0, 4, 2), ...undoInputs],
  );
  const patched = String(read(apkallone));
  assert.match(
    patched,
    /^aux\.AddFusionProcFunRep\(c,.*IsFusionSetCard\(0x9d\).*Card.IsFusionAttribute.*end,2,true\)/s,
  );
  assert.doesNotMatch(patched, /FShaddollOperation/);
  assert.ok(patched.endsWith("local e2=Effect.CreateEffect(c)"));
  assert.equal(read("./script/c95072744.lua"), "unchanged");
  assert.equal(read(path), "unchanged");
  assert.equal(scripts(apkallone), registration);
  assert.deepEqual(undoInputs, original);
});

test("only an undo for the selected Apkallone with a known script can retry", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const [fusion, first, second] = undoPrompts();
  const otherPlayer = undoPrompts()[1];
  otherPlayer.payload[0] = 0;
  const [choice, material, undo] = undoInputs;
  for (const requests of [
    [selection(16, 94977269, 50907446), first, second],
    [fusion, otherPlayer, second],
    [fusion, first, selection(16, 32467459, 4939890)],
    [fusion, first, prompts()[2]],
    [first, second],
  ])
    assert.equal(
      await retryShaddollFusion(unexpected, header, requests, undoInputs),
      unexpected,
    );
  for (const inputs of [
    [Uint8Array.of(1, 0), material, undo],
    [choice, Uint8Array.of(1, 3), undo],
    [choice, Uint8Array.of(1, 0), undo],
    [choice, material, Uint8Array.of(1, 1)],
    [choice, material, Uint8Array.of(1, 3)],
    [choice, material, Uint8Array.of(1, 2, 0)],
  ])
    assert.equal(
      await retryShaddollFusion(unexpected, header, undoPrompts(), inputs),
      unexpected,
    );
  assert.equal(
    await retryShaddollFusion(unexpected, null, undoPrompts(), undoInputs),
    unexpected,
  );
  const unknown = () => registration;
  assert.equal(
    await retryShaddollFusion(unknown, header, undoPrompts(), undoInputs),
    unknown,
  );
});
