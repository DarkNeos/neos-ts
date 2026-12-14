import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test, type TestContext } from "node:test";
import {
  YGOProMsgRetry,
  YGOProMsgSelectCard,
  YGOProMsgSelectChain,
  YGOProMsgSelectIdleCmd,
} from "ygopro-msg-encode";

import { requiresCoreResponse } from "../../src/api/ocgcore/coreMessages.ts";
import { replayScriptReader } from "../../src/api/ocgcore/replayScriptHistory.ts";
import { parseYrp } from "../../src/api/ocgcore/yrp.ts";
import { replayFixture } from "../helpers/codecFixtures.ts";
import { localReplayResources } from "../helpers/localReplayResources.ts";

const { createDuelFromYrp, createOcgcoreWrapper, ZipScriptReader } =
  createRequire(import.meta.url)(
    "koishipro-core.js",
  ) as typeof import("koishipro-core.js");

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

function mockCallRevision(t: TestContext, current: Uint8Array) {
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
}

test("the matching revision loses only Call's Battle Phase check for this duel", async (t) => {
  const original = "before\n\te2:SetCondition(aux.bpcon)\nafter\n";
  const current = new TextEncoder().encode(original);
  const scripts = (name: string) => (name === path ? current : null);
  mockCallRevision(t, current);
  const read = await replayScriptReader(scripts, recordedAt(change - 1));
  assert.equal(read(path), "before\nafter\n");
  assert.equal(read("./script/c123.lua"), null);
  assert.equal(new TextDecoder().decode(scripts(path)!), original);
  const modern = await replayScriptReader(scripts, recordedAt(change));
  assert.equal(modern(path), current);
});

test("a valid activation index can send a card selection to the wrong chain prompt", async (t) => {
  const fixture = new URL(
    "../fixtures/yrp-comparison/activation-order.lua",
    import.meta.url,
  );
  // The mocked revision has LF endings even on a CRLF checkout.
  const source = await readFile(fixture, "utf8");
  const script = new TextEncoder().encode(source.replaceAll("\r\n", "\n"));
  mockCallRevision(t, script);
  const resources = await localReplayResources();
  const base = await ZipScriptReader(...resources.scripts);
  const data = replayFixture({
    yrp2: true,
    host: [57312333, 89631139, 46986414],
    responses: [Uint8Array.of(5, 0, 1, 0), Uint8Array.of(1, 1)],
  });

  const header = new DataView(data);
  header.setUint8(64, 1); // ExtendedReplayHeader version in 22032.

  async function prompts(time: number) {
    header.setUint32(20, time, true);
    const wrapper = await createOcgcoreWrapper();
    t.after(() => wrapper.finalize());
    const scripts = await replayScriptReader(
      (name) => (name === path ? script : base(name)),
      parseYrp(data).header,
    );
    wrapper.setScriptReader(scripts).setCardReader((code) => ({
      code,
      type: code === 57312333 ? 2 : 17,
    }));
    const { duel, yrp } = createDuelFromYrp(wrapper, new Uint8Array(data));
    const ids: number[] = [];
    try {
      for (let batch = 0; batch < 50; batch++) {
        for (const { identifier } of duel.process().messages ?? []) {
          if (
            identifier !== YGOProMsgRetry.identifier &&
            !requiresCoreResponse(identifier)
          )
            continue;
          const response = yrp.responses[ids.length];
          ids.push(identifier);
          if (!response || identifier === YGOProMsgRetry.identifier) return ids;
          duel.setResponse(response);
        }
      }
      assert.fail("Expected a chain prompt or a rejected response");
    } finally {
      duel.endDuel();
    }
  }

  const idle = YGOProMsgSelectIdleCmd.identifier;
  const chain = YGOProMsgSelectChain.identifier;
  assert.deepEqual(await prompts(1794808641), [
    idle,
    YGOProMsgSelectCard.identifier,
    chain,
  ]);
  assert.deepEqual(await prompts(change), [
    idle,
    chain,
    YGOProMsgRetry.identifier,
  ]);
});
