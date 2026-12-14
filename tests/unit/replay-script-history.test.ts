import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLAY_ID_YRP1 } from "ygopro-yrp-encode";

import { withReplayScriptHistory } from "../../src/api/ocgcore/replayScriptHistory.ts";
import { parseYrp } from "../../src/api/ocgcore/yrp.ts";
import { replayFixture } from "../helpers/codecFixtures.ts";

const call = "./script/c57312333.lua";
const condition = "\te2:SetCondition(aux.bpcon)\n";
const cost = "\te2:SetCost(c57312333.atkcost)\n";

function recordedAt(seconds: number) {
  const data = replayFixture({ yrp2: true });
  const view = new DataView(data);
  view.setUint32(20, seconds, true);
  view.setUint8(64, 1);
  return parseYrp(data).header!;
}

test("only the historical duel sees Amazoness Call without the battle phase check", () => {
  const source = condition + cost;
  const bytes = new TextEncoder().encode(source);
  const read = () => bytes;
  const historical = withReplayScriptHistory(read, recordedAt(1794808641));
  assert.equal(historical(call), cost);
  assert.equal(historical("./script/c123.lua"), bytes);
  assert.equal(historical("./single/c57312333.lua"), bytes);
  assert.equal(new TextDecoder().decode(bytes), source);
  const cutoff = Date.parse("2026-11-28T03:33:24Z") / 1000;
  assert.equal(
    withReplayScriptHistory(read, recordedAt(cutoff - 1))(call),
    cost,
  );
  assert.equal(withReplayScriptHistory(read, recordedAt(cutoff)), read);
});

test("unknown recording dates and layouts keep the supplied script reader", () => {
  const read = () => condition + cost;
  const legacy = recordedAt(1794808641);
  legacy.id = REPLAY_ID_YRP1;
  const unknown = recordedAt(1794808641);
  unknown.headerVersion = 2;
  for (const header of [null, legacy, unknown, recordedAt(0), recordedAt(1234)])
    assert.equal(withReplayScriptHistory(read, header), read);
});

test("the rollback requires the matching graveyard cost and preserves missing scripts", () => {
  const header = recordedAt(1794808641);
  for (const value of [undefined, null, cost, condition + "otherCost()\n"])
    assert.equal(withReplayScriptHistory(() => value, header)(call), value);
  const crlf = (condition + cost).replaceAll("\n", "\r\n");
  assert.equal(
    withReplayScriptHistory(() => crlf, header)(call),
    cost.replace("\n", "\r\n"),
  );
});
