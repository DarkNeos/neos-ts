import assert from "node:assert/strict";
import { test } from "node:test";
import {
  YGOProMsgChaining,
  YGOProMsgNewTurn,
  YGOProMsgSelectIdleCmd,
} from "ygopro-msg-encode";
import { REPLAY_ID_YRP2, ReplayHeader } from "ygopro-yrp-encode";

import { retryReplayScripts } from "../../src/api/ocgcore/replayScriptHistory.ts";

const start = Date.parse("2026-10-24T08:27:17Z") / 1000;
const end = Date.parse("2026-11-06T05:44:08Z") / 1000;
const path = "./script/c31439641.lua";
const source =
  "before\n\taux.RegisterSynchroMaterialRequire(c,tp,s.tlmfilter,RESET_PHASE+PHASE_END)\nafter\n";
const choice = Uint8Array.of(1, 0, 6, 0);

function header(hash = start) {
  return Object.assign(new ReplayHeader(), { id: REPLAY_ID_YRP2, hash });
}

function packet(message: { toPayload(): Uint8Array }) {
  const raw = message.toPayload();
  return { type: raw[0], payload: raw.slice(1) };
}

function activation(overrides: Partial<YGOProMsgChaining> = {}) {
  return packet(
    Object.assign(new YGOProMsgChaining(), {
      code: 101307018,
      controller: 0,
      location: 4,
      desc: 31439641 * 16,
      ...overrides,
    }),
  );
}

// Record 331 has five Extra Deck monsters followed by 38331244 in hand.
const prompt = {
  type: YGOProMsgSelectIdleCmd.identifier,
  payload: Uint8Array.from(
    Buffer.from(
      "000006dd40ac04004001be23a70200400971c4d80100400a2a86960200400c9fd2090600400d6ce34802000201" +
        "00000002ea98d104001000a18e194d943aa70500100241a9735a000101",
      "hex",
    ),
  ),
};

test("the rejected Special Summon retries only the matching Tamayori revision", async (t) => {
  // The real archive digest is checked in the lobby comparison.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (name: string, bytes: Uint8Array) => {
      assert.equal(name, "SHA-256");
      assert.equal(new TextDecoder().decode(bytes), source);
      return Uint8Array.from(
        Buffer.from(
          "380cfd176dab2b0d605e5eac1ddde39f5f758a244ef5e187b7967e271e8c1949",
          "hex",
        ),
      ).buffer;
    },
  );
  const scripts = (file: string) => (file === path ? source : null);
  const records = [activation(), activation({ code: 38114652 }), prompt];
  const response = Uint8Array.of(0, ...choice).subarray(1);
  for (const time of [start, end - 1]) {
    const read = await retryReplayScripts(scripts, header(time), records, [
      response,
    ]);
    assert.equal(read(path), "before\nafter\n");
    assert.equal(read("./script/procedure.lua"), null);
  }
  assert.equal(scripts(path), source);
  assert.deepEqual([...response], [1, 0, 6, 0]);
});

test("other dates, effects, players, turns and responses leave scripts alone", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const records = [activation(), prompt];
  for (const date of [
    null,
    Object.assign(new ReplayHeader(), { id: 0x31707279, hash: start }),
    header(0),
    header(start - 1),
    header(end),
  ])
    assert.equal(
      await retryReplayScripts(unexpected, date, records, [choice]),
      unexpected,
    );
  for (const history of [
    [prompt],
    [activation()],
    [activation({ code: 31439641 }), prompt],
    [activation({ controller: 1 }), prompt],
    [activation({ location: 16 }), prompt],
    [activation({ desc: 31439641 * 16 + 1 }), prompt],
    [activation(), packet(new YGOProMsgNewTurn()), prompt],
  ])
    assert.equal(
      await retryReplayScripts(unexpected, header(), history, [choice]),
      unexpected,
    );
  for (const bytes of [
    [1, 0],
    [5, 0, 6, 0],
    [1, 0, 5, 0],
    [1, 0, 7, 0],
    [1, 0, 6, 1],
  ])
    assert.equal(
      await retryReplayScripts(unexpected, header(), records, [
        Uint8Array.from(bytes),
      ]),
      unexpected,
    );
  for (const read of [() => source, () => null])
    assert.equal(
      await retryReplayScripts(read, header(), records, [choice]),
      read,
    );
});
