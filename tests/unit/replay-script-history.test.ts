import assert from "node:assert/strict";
import { test } from "node:test";

import { replayScriptReader } from "../../src/api/ocgcore/replayScriptHistory.ts";
import { parseYrp } from "../../src/api/ocgcore/yrp.ts";
import { replayFixture } from "../helpers/codecFixtures.ts";

const path = "./script/c57312333.lua";
const change = Date.parse("2026-11-28T03:33:24Z") / 1000;

function recordedAt(time: number, yrp2 = true) {
  const bytes = replayFixture({ yrp2 });
  new DataView(bytes).setUint32(20, time, true);
  return parseYrp(bytes).header;
}

test("only earlier dated YRP2 games consult the historical script", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  for (const header of [
    null,
    recordedAt(0),
    recordedAt(1),
    recordedAt(change - 1, false),
    recordedAt(change),
    recordedAt(change + 1),
  ]) {
    assert.equal(await replayScriptReader(unexpected, header), unexpected);
  }
});

test("missing and unfamiliar scripts pass through even with the same condition", async () => {
  const old = recordedAt(change - 1);
  const missing = () => null;
  const custom = () => "\te2:SetCondition(aux.bpcon)\n";
  assert.equal(await replayScriptReader(missing, old), missing);
  assert.equal(await replayScriptReader(custom, old), custom);
});

test("the matching revision loses only Call's Battle Phase check for this duel", async (t) => {
  const original = "before\n\te2:SetCondition(aux.bpcon)\nafter\n";
  const current = new TextEncoder().encode(original);
  const scripts = (name: string) => (name === path ? current : null);
  // Keep the upstream script out of the fixture. The lobby comparison checks
  // the actual digest against the resource snapshot.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (algorithm: string, bytes: Uint8Array) => {
      assert.equal(algorithm, "SHA-256");
      assert.deepEqual(bytes, current);
      return Uint8Array.from(
        Buffer.from(
          "996fc6f0ca55120575043dabbc4fbd605e908582e8379bede2cb2026ef36ee3c",
          "hex",
        ),
      ).buffer;
    },
  );
  const read = await replayScriptReader(scripts, recordedAt(change - 1));
  assert.equal(read(path), "before\nafter\n");
  assert.equal(read("./script/c123.lua"), null);
  assert.equal(new TextDecoder().decode(scripts(path)!), original);
  const modern = await replayScriptReader(scripts, recordedAt(change));
  assert.equal(modern(path), current);
});
