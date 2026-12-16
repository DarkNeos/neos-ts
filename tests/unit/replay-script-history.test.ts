import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test, type TestContext } from "node:test";
import {
  YGOProMsgRetry,
  YGOProMsgSelectCard,
  YGOProMsgSelectChain,
  YGOProMsgSelectDisField,
  YGOProMsgSelectPlace,
  YGOProMsgSelectIdleCmd,
} from "ygopro-msg-encode";

import { requiresCoreResponse } from "../../src/api/ocgcore/coreMessages.ts";
import {
  replayScriptReader,
  retryReplayScripts,
} from "../../src/api/ocgcore/replayScriptHistory.ts";
import { parseYrp } from "../../src/api/ocgcore/yrp.ts";
import { replayFixture } from "../helpers/codecFixtures.ts";
import { localReplayResources } from "../helpers/localReplayResources.ts";

const { createDuelFromYrp, createOcgcoreWrapper, ZipScriptReader } =
  createRequire(import.meta.url)(
    "koishipro-core.js",
  ) as typeof import("koishipro-core.js");

const path = "./script/c57312333.lua";
const callHash =
  "996fc6f0ca55120575043dabbc4fbd605e908582e8379bede2cb2026ef36ee3c";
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

function mockRevision(t: TestContext, current: Uint8Array, hash: string) {
  // Keep the upstream script out of the fixture. The lobby comparison checks
  // the actual digest against the resource snapshot.
  t.mock.method(
    crypto.subtle,
    "digest",
    async (algorithm: string, bytes: Uint8Array) => {
      assert.equal(algorithm, "SHA-256");
      assert.deepEqual(bytes, current);
      return Uint8Array.from(Buffer.from(hash, "hex")).buffer;
    },
  );
}

test("the matching revision loses only Call's Battle Phase check for this duel", async (t) => {
  const original = "before\n\te2:SetCondition(aux.bpcon)\nafter\n";
  const current = new TextEncoder().encode(original);
  const scripts = (name: string) => (name === path ? current : null);
  mockRevision(t, current, callHash);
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
  mockRevision(t, script, callHash);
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

const raPath = "./script/c10000100.lua";
const raIntroduced = Date.parse("2026-08-14T07:52:00Z") / 1000;
const grouped = Date.parse("2026-11-11T15:25:57Z") / 1000;
const zone0 = Uint8Array.of(1, 4, 0);
const zone2 = Uint8Array.of(1, 4, 2);
const packed = Uint8Array.of(...zone0, ...zone2);

function zones(count = 2) {
  const prompt = new YGOProMsgSelectDisField();
  prompt.player = 0;
  prompt.count = count;
  prompt.flag = 0xfffaffff;
  return { type: prompt.identifier, payload: prompt.toPayload().slice(1) };
}

test("only a rejected single triple from prerelease Ra can restore its zone prompts", async () => {
  const unexpected = () => assert.fail("unexpected script read");
  const old = recordedAt(grouped - 1);
  const place = { ...zones(), type: YGOProMsgSelectPlace.identifier };
  for (const [header, prompt, input, source] of [
    [null, zones(), zone0, 101307030],
    [recordedAt(raIntroduced - 1), zones(), zone0, 101307030],
    [recordedAt(grouped), zones(), zone0, 101307030],
    [recordedAt(grouped - 1, false), zones(), zone0, 101307030],
    [old, zones(), zone0, undefined],
    [old, zones(), zone0, 66122213],
    [old, zones(), zone0, 10000100],
    [old, zones(1), zone0, 101307030],
    [old, place, zone0, 101307030],
    [old, zones(), packed, 101307030],
    [old, zones(), Uint8Array.of(1, 4), 101307030],
  ] as const)
    assert.equal(
      await retryReplayScripts(unexpected, header, [prompt], [input], source),
      unexpected,
    );
  for (const read of [() => null, () => "custom script"])
    assert.equal(
      await retryReplayScripts(read, old, [zones()], [zone0], 101307030),
      read,
    );
});

test("the core consumes one triple per historical Ra prompt and excludes previous choices", async (t) => {
  // Expose the resulting opposing zone mask through player 0’s LP.
  const script = new TextEncoder().encode(`
LOCATION_MZONE=4
function c10000100.initial_effect(c)
  local setup=Effect.GlobalEffect()
  setup:SetType(0x802)
  setup:SetCode(1040)
  setup:SetLabel(2)
  setup:SetOperation(function(e,tp)
    local fdzone=5
    local dis=Duel.SelectField(tp,e:GetLabel(),0,LOCATION_MZONE,(~fdzone|0x60)<<16)
    Duel.SetLP(tp,dis>>16)
    e:Reset()
  end)
  Duel.RegisterEffect(setup,0)
end`);
  mockRevision(
    t,
    script,
    "6cee42965d421ee92eb0519867e6bb543b1c0ffaa75af65d95cb6d4318e347b2",
  );
  const base = await ZipScriptReader(...(await localReplayResources()).scripts);
  const current = (name: string) => (name === raPath ? script : base(name));
  const historical = await retryReplayScripts(
    current,
    recordedAt(raIntroduced),
    [zones()],
    [zone0],
    101307030,
  );
  const data = replayFixture({ yrp2: true, host: [10000100, 89631139] });

  async function run(read: typeof historical, ...inputs: Uint8Array[]) {
    const wrapper = await createOcgcoreWrapper();
    t.after(() => wrapper.finalize());
    wrapper
      .setScriptReader(read)
      .setCardReader((code) => ({ code, type: code === 10000100 ? 2 : 17 }));
    const { duel } = createDuelFromYrp(wrapper, new Uint8Array(data));
    const prompts = [];
    try {
      for (let batch = 0; batch < 50; batch++) {
        for (const msg of duel.process().messages ?? []) {
          if (msg.identifier === YGOProMsgRetry.identifier)
            return [...prompts, "retry"];
          if (msg.identifier === YGOProMsgSelectDisField.identifier) {
            const { count, flag } = msg as YGOProMsgSelectDisField;
            prompts.push([count, flag >>> 0]);
            const input = inputs.shift();
            assert.ok(input, "Unexpected extra zone prompt");
            duel.setResponse(input);
          } else if (requiresCoreResponse(msg.identifier)) {
            assert.equal(inputs.length, 0);
            return [...prompts, duel.queryFieldInfo().field.players[0].lp];
          }
        }
      }
      assert.fail("Expected a rejection or the next prompt");
    } finally {
      duel.endDuel();
    }
  }

  assert.deepEqual(await run(current, zone0), [[2, 0xfffaffff], "retry"]);
  assert.deepEqual(await run(current, packed), [[2, 0xfffaffff], 5]);
  assert.deepEqual(await run(historical, zone0, zone2), [
    [1, 0xfffaffff],
    [1, 0xfffbffff],
    5,
  ]);
  assert.deepEqual(await run(historical, zone2, zone2), [
    [1, 0xfffaffff],
    [1, 0xfffeffff],
    "retry",
  ]);
});
