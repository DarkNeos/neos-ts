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
const unchangedCode = (code: number) => code;
const change = Date.parse("2026-11-28T03:33:24Z") / 1000;

function recordedAt(time: number, yrp2 = true) {
  const bytes = replayFixture({ yrp2 });
  new DataView(bytes).setUint32(20, time, true);
  return parseYrp(bytes);
}

test("only earlier dated YRP2 games consult the historical script", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  for (const yrp of [
    Object.assign(recordedAt(0), { header: null }),
    recordedAt(0),
    recordedAt(1),
    recordedAt(change - 1, false),
    recordedAt(change),
    recordedAt(change + 1),
  ]) {
    assert.equal(
      await replayScriptReader(unexpected, yrp, unexpected),
      unexpected,
    );
  }
});

test("missing and unfamiliar scripts pass through even with the same condition", async () => {
  const old = recordedAt(change - 1);
  const missing = () => null;
  const custom = () => "\te2:SetCondition(aux.bpcon)\n";
  assert.equal(await replayScriptReader(missing, old, unchangedCode), missing);
  assert.equal(await replayScriptReader(custom, old, unchangedCode), custom);
});

function mockRevisions(t: TestContext, call: Uint8Array, tamayori?: string) {
  // Keep the upstream script out of the fixture. The lobby comparison checks
  // the actual digest against the resource snapshot.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (algorithm: string, bytes: Uint8Array) => {
      assert.equal(algorithm, "SHA-256");
      const matchesTamayori =
        tamayori !== undefined && new TextDecoder().decode(bytes) === tamayori;
      if (!matchesTamayori) assert.deepEqual(bytes, call);
      return Uint8Array.from(
        Buffer.from(
          matchesTamayori
            ? "380cfd176dab2b0d605e5eac1ddde39f5f758a244ef5e187b7967e271e8c1949"
            : "996fc6f0ca55120575043dabbc4fbd605e908582e8379bede2cb2026ef36ee3c",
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
  mockRevisions(t, current);
  const read = await replayScriptReader(
    scripts,
    recordedAt(change - 1),
    unchangedCode,
  );
  assert.equal(read(path), "before\nafter\n");
  assert.equal(read("./script/c123.lua"), null);
  assert.equal(new TextDecoder().decode(scripts(path)!), original);
  const modern = await replayScriptReader(
    scripts,
    recordedAt(change),
    unchangedCode,
  );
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
  mockRevisions(t, script);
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
      parseYrp(data),
      unchangedCode,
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

const tamayori = "./script/c31439641.lua";
const restriction =
  "\taux.RegisterSynchroMaterialRequire(c,tp,s.tlmfilter,RESET_PHASE+PHASE_END)\n";
const guarded = Date.parse("2026-10-24T08:27:17Z") / 1000;
const helperAdded = Date.parse("2026-11-26T09:41:45Z") / 1000;
const resolve = (code: number) => (code === 101307018 ? 31439641 : code);

function tamayoriReplay(time: number, yrp2 = true) {
  const bytes = replayFixture({ yrp2, tag: true, host: [101307018] });
  new DataView(bytes).setUint32(20, time, true);
  return parseYrp(bytes);
}

test("only the mapped prerelease Tamayori in the guarded interval consults the released script", async () => {
  const read = (name: string) => {
    assert.notEqual(name, tamayori);
    return null;
  };
  const released = tamayoriReplay(guarded);
  released.hostDeck!.main = [31439641];
  const mixed = tamayoriReplay(guarded);
  mixed.clientDeck!.main = [31439641];
  for (const yrp of [
    mixed,
    tamayoriReplay(guarded - 1),
    tamayoriReplay(helperAdded),
    tamayoriReplay(guarded, false),
    released,
  ])
    assert.equal(await replayScriptReader(read, yrp, resolve), read);
  const old = tamayoriReplay(guarded);
  assert.equal(await replayScriptReader(read, old, unchangedCode), read);
  const custom = () => restriction;
  assert.equal(await replayScriptReader(custom, old, resolve), custom);
});

test("Tamayori skips only the restriction and composes with Call for this import", async (t) => {
  const call = "\te2:SetCondition(aux.bpcon)\n";
  const current = "summon()\n" + restriction + "end\n";
  const scripts = (name: string) =>
    name === tamayori ? current : name === path ? call : null;
  mockRevisions(t, new TextEncoder().encode(call), current);
  for (const time of [guarded, 1793526698, helperAdded - 1]) {
    const yrp = tamayoriReplay(time);
    if (time === guarded) {
      yrp.tagClientDeck!.main = yrp.hostDeck!.main;
      yrp.hostDeck!.main = [89631139];
    }
    const read = await replayScriptReader(scripts, yrp, resolve);
    assert.equal(read(tamayori), "summon()\nend\n");
    assert.equal(read(path), "");
    assert.equal(read("./script/procedure.lua"), null);
    assert.equal(scripts(tamayori), current);
  }
  const modern = await replayScriptReader(
    scripts,
    tamayoriReplay(helperAdded),
    resolve,
  );
  assert.equal(modern(tamayori), current);
  assert.equal(modern(path), "");
});
