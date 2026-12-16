import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BattleCmdType,
  YGOProMsgChainEnd,
  YGOProMsgChaining,
  YGOProMsgSelectBattleCmd,
  YGOProMsgSelectChain,
  YGOProMsgSelectChain_ChainInfo,
} from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, ReplayHeader } from "ygopro-yrp-encode";

import { retryRaBattle } from "../../src/api/ocgcore/replayScriptHistory.ts";

const path = "./script/c85804398.lua";
const revision =
  "8d11be072f6a831507891e393c1bbcf1f0fd2c7e11be213ad54a80f470f54f0b";
const start = Date.parse("2026-10-30T16:04:26Z") / 1000;
const change = Date.parse("2026-11-28T05:28:54Z") / 1000;
const recordedAt = (hash: number) =>
  Object.assign(new ReplayHeader(), { id: REPLAY_ID_YRP2, hash });
const header = recordedAt(1793583958);

// Raw chain source, end and rejected prompt in 02018.yrp.
const source = {
  type: YGOProMsgChaining.identifier,
  payload: Uint8Array.from(
    Buffer.from("acd2090600080205000802e156d45101", "hex"),
  ),
};
const end = { type: YGOProMsgChainEnd.identifier, payload: new Uint8Array() };
const prompt = {
  type: YGOProMsgSelectChain.identifier,
  payload: Uint8Array.of(1, 0, 0, 0, 128, 0, 0, 0, 128, 4, 0),
};
const records = [source, end, prompt];
const attack = Uint8Array.of(1, 0, 1, 0);

test("the recorded attack can retry the prerelease trigger and damage filters together", async (t) => {
  // The real digest is checked by replay:compare against the supplied archive.
  const original =
    "c:GetPreviousTypeOnField()&TYPE_MONSTER~=0\naux.covcheck(c)";
  const bytes = new TextEncoder().encode(original);
  const scripts = (file: string) => (file === path ? bytes : "other");
  t.mock.method(
    crypto.subtle,
    "digest",
    async (name: string, data: Uint8Array) => {
      assert.equal(name, "SHA-256");
      assert.deepEqual(data, bytes);
      return Uint8Array.from(Buffer.from(revision, "hex")).buffer;
    },
  );
  const input = Uint8Array.of(99, ...attack).subarray(1);
  for (const hash of [start, header.hash, change - 1]) {
    const read = await retryRaBattle(scripts, recordedAt(hash), records, input);
    assert.equal(read(path), "c:IsType(TYPE_MONSTER)\nc:IsType(TYPE_MONSTER)");
    assert.equal(read("./script/c79654215.lua"), "other");
  }
  assert.deepEqual(input, attack);
  assert.equal(new TextDecoder().decode(bytes), original);
});

test("only an attack rejected after the prerelease recovery matches", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  for (const h of [
    null,
    new ReplayHeader(),
    recordedAt(start - 1),
    recordedAt(change),
    recordedAt(change + 1),
    Object.assign(recordedAt(start), { id: 0x31707279 }),
  ])
    assert.equal(
      await retryRaBattle(unexpected, h, records, attack),
      unexpected,
    );
  for (const response of [
    undefined,
    attack.slice(0, 2),
    Uint8Array.of(BattleCmdType.ACTIVATE, 0, 1, 0),
    Uint8Array.of(1, 1, 1, 0),
    Uint8Array.of(255, 255, 255, 255),
  ])
    assert.equal(
      await retryRaBattle(unexpected, header, records, response),
      unexpected,
    );

  const link = new YGOProMsgChaining().fromPayload(
    Uint8Array.of(source.type, ...source.payload),
  );
  const chain = new YGOProMsgSelectChain().fromPayload(
    Uint8Array.of(prompt.type, ...prompt.payload),
  );
  for (const other of [
    [end, prompt],
    [source, prompt],
    [source, end, { ...prompt, type: YGOProMsgSelectBattleCmd.identifier }],
    ...[
      { code: 85804398 },
      { desc: 85804398 * 16 },
      { controller: 1 },
      { location: 4 },
      { chainCount: 2 },
    ].map((fields) => [
      source,
      end,
      {
        ...source,
        payload: new YGOProMsgChaining()
          .fromPartial({ ...link, ...fields })
          .toPayload()
          .slice(1),
      },
      end,
      prompt,
    ]),
    ...[
      { player: 0 },
      { hint0: 0 },
      { hint1: 32768 },
      { count: 1, chains: [new YGOProMsgSelectChain_ChainInfo()] },
    ].map((fields) => [
      source,
      end,
      {
        ...prompt,
        payload: new YGOProMsgSelectChain()
          .fromPartial({ ...chain, ...fields })
          .toPayload()
          .slice(1),
      },
    ]),
  ])
    assert.equal(
      await retryRaBattle(unexpected, header, other, attack),
      unexpected,
    );
});

test("missing or unrecognized Ra scripts leave the rejection intact", async () => {
  for (const scripts of [
    () => null,
    () => "c:GetPreviousTypeOnField()&TYPE_MONSTER~=0",
  ])
    assert.equal(
      await retryRaBattle(scripts, header, records, attack),
      scripts,
    );
});
