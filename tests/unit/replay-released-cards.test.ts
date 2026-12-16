import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import * as wire from "ygopro-msg-encode";
import { YGOProYrp } from "ygopro-yrp-encode";
import { writeYrp3dPackets } from "ygopro-yrp3d-encode";

import { normalizeShuffleSetCard } from "../../src/api/ocgcore/ocgAdapter/shuffleSetCard.ts";
import {
  parseReleasedCardCodes,
  resolveReleasedCardCodeFromMap,
  resolveReleasedCardDescription,
} from "../../src/api/releasedCardCodeMap.ts";
import { replayFixture } from "../helpers/codecFixtures.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
// 复用项目现有的 esbuild 单测打包方式加载包含 namespace 语法的协议适配模块。
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { decodeGame } from "./src/api/ocgcore/ocgAdapter/decodeGame";
      export { prepareReplayTimeline } from "./src/api/ocgcore/replay";
      export { ygopro } from "./src/api/ocgcore/protocol";
      export {
        createReleasedCardReader,
        createReleasedCardScriptReader,
        gameMessageHasPossibleReleasedCard,
        replayDecksHavePossibleReleasedCard,
        resolveAnnounceCardResponse,
        resolveGameMessageCardCodes,
        resolveReplayDecks,
        resolveYrpDecks,
        yrpHasPossibleReleasedCard,
      } from "./src/api/ocgcore/replayReleasedCards";
    `,
    resolveDir: root,
    loader: "ts",
  },
  alias: { "@": path.join(root, "src") },
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  write: false,
});
const filename = path.join(root, ".replay-released-cards-unit.cjs");
const mod = new Module(filename);
mod.filename = filename;
mod.paths = (
  Module as unknown as { _nodeModulePaths: (p: string) => string[] }
)._nodeModulePaths(root);
(mod as unknown as { _compile: (code: string, name: string) => void })._compile(
  outputFiles![0].text,
  filename,
);
const {
  decodeGame,
  ygopro,
  createReleasedCardReader,
  createReleasedCardScriptReader,
  gameMessageHasPossibleReleasedCard,
  replayDecksHavePossibleReleasedCard,
  resolveAnnounceCardResponse,
  resolveGameMessageCardCodes,
  resolveReplayDecks,
  resolveYrpDecks,
  prepareReplayTimeline,
  yrpHasPossibleReleasedCard,
} = mod.exports;

const OLD_CODE = 101305001;
const OLD_CODE_B = 101305002;
const HIGH_BIT_TEMP_CODE = 135000001;
const OFFICIAL_CODE = 89631139;
const OFFICIAL_CODE_B = 46986414;

const released = new Set([OFFICIAL_CODE, OFFICIAL_CODE_B]);
const changes = parseReleasedCardCodes({
  [OLD_CODE]: OFFICIAL_CODE,
  [OLD_CODE_B]: 101305099,
  101305099: OFFICIAL_CODE_B,
  [HIGH_BIT_TEMP_CODE]: OFFICIAL_CODE,
  101305777: 101305778,
  101305778: 101305777,
  101305888: 99999999,
  12345: OFFICIAL_CODE,
  bad: "invalid",
});
const resolveCode = (code: number) =>
  resolveReleasedCardCodeFromMap(code, changes, (target) =>
    released.has(target),
  );

test("parseReleasedCardCodes and resolveReleasedCardCodeFromMap validate targets and follow chains safely", () => {
  assert.throws(() => parseReleasedCardCodes(null));
  assert.throws(() => parseReleasedCardCodes([]));
  assert.equal(changes[12345], undefined);
  assert.equal(resolveCode(OLD_CODE), OFFICIAL_CODE);
  assert.equal(resolveCode(OLD_CODE_B), OFFICIAL_CODE_B);
  // 未收录在正式卡库、循环跳转和普通正式卡号均保持原值。
  assert.equal(resolveCode(101305888), 101305888);
  assert.equal(resolveCode(101305777), 101305777);
  assert.equal(resolveCode(OFFICIAL_CODE), OFFICIAL_CODE);
});

test("resolveReleasedCardDescription updates temporary card codes including values above 2^27", () => {
  const normalDesc = ((OLD_CODE << 4) | 3) >>> 0;
  assert.equal(
    resolveReleasedCardDescription(normalDesc, resolveCode),
    ((OFFICIAL_CODE << 4) | 3) >>> 0,
  );
  const highDesc = ((HIGH_BIT_TEMP_CODE << 4) | 5) >>> 0;
  assert.equal(
    resolveReleasedCardDescription(highDesc, resolveCode),
    ((OFFICIAL_CODE << 4) | 5) >>> 0,
  );
  // 系统文案编号不应被替换。
  assert.equal(resolveReleasedCardDescription(1211, resolveCode), 1211);
});

test("MSG_HINT decodes a signed effect word and preserves the string index on release", () => {
  const { HintType } = ygopro.StocGameMessage.MsgHint;
  for (const type of [
    HintType.HINT_OPSELECTED,
    HintType.HINT_EVENT,
    HintType.HINT_MESSAGE,
  ]) {
    const message = decodeGame(
      new wire.YGOProMsgHint()
        .fromPartial({
          type,
          player: 0,
          desc: (HIGH_BIT_TEMP_CODE << 4) | 5,
        })
        .toPayload(),
    );
    assert.equal(message.hint.hint_data, -2134967275);
    assert.equal(gameMessageHasPossibleReleasedCard(message), true);
    assert.equal(
      resolveGameMessageCardCodes(message, resolveCode).hint.hint_data,
      1434098229,
    );
  }
});

test("resolveYrpDecks and resolveReplayDecks preserve order, duplicates, TAG decks and missing slots", () => {
  const raw = replayFixture({
    tag: true,
    host: [OLD_CODE, 0, OLD_CODE],
    client: [OFFICIAL_CODE_B],
  });
  const yrp = new YGOProYrp().fromYrp(new Uint8Array(raw));
  yrp.tagHostDeck!.main = [OLD_CODE_B, OFFICIAL_CODE];
  yrp.tagClientDeck!.main = [101305888, OLD_CODE];
  assert.equal(yrpHasPossibleReleasedCard(yrp), true);

  const resolved = resolveYrpDecks(yrp, resolveCode);
  assert.deepEqual(resolved.hostDeck?.main, [OFFICIAL_CODE, 0, OFFICIAL_CODE]);
  assert.deepEqual(resolved.tagHostDeck?.main, [
    OFFICIAL_CODE_B,
    OFFICIAL_CODE,
  ]);
  // 未收录正式卡库的旧临时卡保留原编号，已转正卡替换为正式卡。
  assert.deepEqual(resolved.tagClientDeck?.main, [101305888, OFFICIAL_CODE]);
  assert.deepEqual(resolved.clientDeck?.main, [OFFICIAL_CODE_B]);
  // 不修改原 YRP 对象。
  assert.equal(yrp.hostDeck?.main[0], OLD_CODE);

  const extracted = [
    {
      player: "Alice",
      game: 1,
      deckName: "录像 1 - Alice",
      main: [OLD_CODE, OLD_CODE_B, OFFICIAL_CODE],
      extra: [101305888],
      side: [],
      complete: true,
      expectedMain: 3,
      expectedExtra: 1,
    },
  ];
  assert.equal(replayDecksHavePossibleReleasedCard(extracted), true);
  const upgraded = resolveReplayDecks(extracted, resolveCode);
  assert.deepEqual(upgraded[0].main, [
    OFFICIAL_CODE,
    OFFICIAL_CODE_B,
    OFFICIAL_CODE,
  ]);
  assert.deepEqual(upgraded[0].extra, [101305888]);
});

test("resolveAnnounceCardResponse converts 4-byte temporary card responses and leaves others untouched", () => {
  const raw = new Uint8Array(4);
  new DataView(raw.buffer).setUint32(0, OLD_CODE, true);
  const converted = resolveAnnounceCardResponse(raw, resolveCode);
  assert.equal(
    new DataView(converted.buffer).getUint32(0, true),
    OFFICIAL_CODE,
  );
  assert.equal(new DataView(raw.buffer).getUint32(0, true), OLD_CODE);

  const short = new Uint8Array([1, 2]);
  assert.equal(resolveAnnounceCardResponse(short, resolveCode), short);
});

test("resolveGameMessageCardCodes normalizes YRP3D cards, reveal bits, hints and descriptions", () => {
  const drawMsg = decodeGame(
    new wire.YGOProMsgDraw()
      .fromPartial({
        player: 0,
        count: 2,
        cards: [(0x80000000 | OLD_CODE) >>> 0, OFFICIAL_CODE_B],
      })
      .toPayload(),
  );
  assert.equal(gameMessageHasPossibleReleasedCard(drawMsg), true);
  const resolvedDraw = resolveGameMessageCardCodes(drawMsg, resolveCode);
  assert.equal(resolvedDraw.gameMsg, "draw");
  assert.deepEqual(resolvedDraw.draw.cards, [
    (0x80000000 | OFFICIAL_CODE) >>> 0,
    OFFICIAL_CODE_B,
  ]);

  const chainingMsg = decodeGame(
    new wire.YGOProMsgChaining()
      .fromPartial({
        code: OLD_CODE,
        controller: 0,
        location: 4,
        sequence: 0,
        subsequence: 0,
        chainCardLocation: {
          controller: 0,
          location: 4,
          sequence: 0,
          position: 1,
        },
        desc: ((OLD_CODE << 4) | 2) >>> 0,
        chainCount: 1,
      })
      .toPayload(),
  );
  const resolvedChain = resolveGameMessageCardCodes(chainingMsg, resolveCode);
  assert.equal(resolvedChain.gameMsg, "chaining");
  assert.equal(resolvedChain.chaining.code, OFFICIAL_CODE);
  assert.equal(
    resolvedChain.chaining.description,
    ((OFFICIAL_CODE << 4) | 2) >>> 0,
  );

  const hintCode = {
    gameMsg: "hint" as const,
    hint: {
      player: 0,
      hint_type: ygopro.StocGameMessage.MsgHint.HintType.HINT_CODE,
      hint_data: OLD_CODE,
    },
  };
  const resolvedHintCode = resolveGameMessageCardCodes(hintCode, resolveCode);
  assert.equal(resolvedHintCode.hint.hint_data, OFFICIAL_CODE);

  const hintSelectCard = {
    gameMsg: "hint" as const,
    hint: {
      player: 0,
      hint_type: ygopro.StocGameMessage.MsgHint.HintType.HINT_SELECTMSG,
      hint_data: OLD_CODE,
      selectPlace: true,
    },
  };
  assert.equal(
    resolveGameMessageCardCodes(hintSelectCard, resolveCode).hint.hint_data,
    OFFICIAL_CODE,
  );

  const hintOpSelected = {
    gameMsg: "hint" as const,
    hint: {
      player: 0,
      hint_type: ygopro.StocGameMessage.MsgHint.HintType.HINT_OPSELECTED,
      hint_data: ((OLD_CODE << 4) | 1) >>> 0,
    },
  };
  assert.equal(
    resolveGameMessageCardCodes(hintOpSelected, resolveCode).hint.hint_data,
    ((OFFICIAL_CODE << 4) | 1) >>> 0,
  );

  const cardHintCode = {
    gameMsg: "none" as const,
    duelEvent: {
      kind: "card-hint" as const,
      location: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.MZONE,
        sequence: 0,
      }),
      type: 2,
      value: OLD_CODE,
    },
  };
  assert.equal(
    resolveGameMessageCardCodes(cardHintCode, resolveCode).duelEvent.value,
    OFFICIAL_CODE,
  );

  const cardHintDesc = {
    gameMsg: "none" as const,
    duelEvent: {
      kind: "card-hint" as const,
      location: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.MZONE,
        sequence: 0,
      }),
      type: 6,
      value: ((OLD_CODE << 4) | 1) >>> 0,
    },
  };
  assert.equal(
    resolveGameMessageCardCodes(cardHintDesc, resolveCode).duelEvent.value,
    ((OFFICIAL_CODE << 4) | 1) >>> 0,
  );

  const tagSwapMsg = decodeGame(
    new wire.YGOProMsgTagSwap()
      .fromPartial({
        player: 0,
        mzoneCount: 1,
        extraCount: 1,
        pzoneCount: 0,
        handCount: 1,
        topCode: (0x80000000 | OLD_CODE) >>> 0,
        handCards: [OLD_CODE_B],
        extraCards: [(0x80000000 | OLD_CODE) >>> 0],
      })
      .toPayload(),
  );
  const resolvedTag = resolveGameMessageCardCodes(tagSwapMsg, resolveCode);
  assert.equal(resolvedTag.top, (0x80000000 | OFFICIAL_CODE) >>> 0);
  assert.deepEqual(resolvedTag.hand, [OFFICIAL_CODE_B]);
  assert.deepEqual(resolvedTag.extra, [(0x80000000 | OFFICIAL_CODE) >>> 0]);

  const updateMsg = {
    gameMsg: "update_data" as const,
    update_data: {
      player: 0,
      zone: ygopro.CardZone.MZONE,
      actions: [
        new ygopro.StocGameMessage.MsgUpdateData.Action({
          code: OLD_CODE,
          alias: OLD_CODE_B,
          overlay_cards: [OLD_CODE, 0],
        }),
      ],
    },
  };
  const resolvedUpdate = resolveGameMessageCardCodes(updateMsg, resolveCode);
  assert.equal(resolvedUpdate.update_data.actions[0].code, OFFICIAL_CODE);
  assert.equal(resolvedUpdate.update_data.actions[0].alias, OFFICIAL_CODE_B);
  assert.deepEqual(resolvedUpdate.update_data.actions[0].overlay_cards, [
    OFFICIAL_CODE,
    0,
  ]);
});

const hintLookup = {
  hasCard: (code: number) => code === 483 || code === 777,
  hasSystemString: (id: number) => id === 505 || id === 777,
  hasDescription: (word: number) => word === 617164466,
};

test("a local shuffle observation follows chain order at its batch boundary", () => {
  const shuffle = new wire.YGOProMsgShuffleHand()
    .fromPartial({ player: 1, count: 2, cards: [OFFICIAL_CODE, OFFICIAL_CODE] })
    .toPayload();
  const bytes = writeYrp3dPackets([
    { type: shuffle[0], payload: shuffle.subarray(1) },
    { type: 3, payload: new Uint8Array() }, // MSG_WAITING in the same batch
  ]).slice().buffer;
  const links = [1, 0].map((sequence) => ({
    code: OFFICIAL_CODE,
    chainCardController: 1,
    chainCardLocation: 2,
    chainCardSequence: sequence,
    chainCardSubsequence: 0,
    triggerController: 1,
    triggerLocation: 2,
    triggerSequence: 1 - sequence,
    desc: 0,
  }));
  const { frames } = prepareReplayTimeline(
    bytes,
    hintLookup,
    new Map([[1, links]]),
  );
  assert.equal(frames[0].chainSources, undefined);
  assert.deepEqual(
    frames[1].chainSources,
    [1, 0].map(
      (sequence) =>
        new ygopro.CardLocation({
          controller: 1,
          zone: ygopro.CardZone.HAND,
          sequence,
        }),
    ),
  );
  assert.equal(
    prepareReplayTimeline(bytes, hintLookup).frames[1].chainSources,
    undefined,
  );
});

test("set shuffle refreshes decode afresh on seek and only accompany local frames", () => {
  const packet = Buffer.from("2408020108010a0108020a0000000000000000", "hex");
  const { cards } = new wire.YGOProMsgShuffleSetCard().fromPayload(
    normalizeShuffleSetCard(packet),
  );
  assert.deepEqual(
    cards.map(({ oldLocation: c }) => [c.controller, c.location, c.sequence]),
    [
      [1, 8, 1],
      [1, 8, 2],
    ],
  );
  assert.equal(
    packet.toString("hex"),
    "2408020108010a0108020a0000000000000000",
  );
  const bytes = writeYrp3dPackets([
    { type: packet[0], payload: packet.subarray(1) },
  ]).slice().buffer;
  // QUERY_CODE is the only reference to the temporary ID.
  const update = Buffer.alloc(15);
  update.set([wire.YGOProMsgUpdateData.identifier, 1, 8, 12, 0, 0, 0, 1]);
  update.writeUInt32LE(OLD_CODE, 11);
  const timeline = prepareReplayTimeline(
    bytes,
    hintLookup,
    undefined,
    new Map([[0, [update]]]),
  );
  assert.deepEqual(timeline.names, ["shuffle_set_card"]);
  assert.equal(timeline.hasPossibleReleasedCard, true);
  const frame = timeline.frames[0];
  const [first] = frame.decodeShuffleUpdates();
  first.update_data.actions[0].code = 0;
  const [again] = frame.decodeShuffleUpdates();
  assert.equal(again.update_data.actions[0].code, OLD_CODE);
  assert.equal(
    resolveGameMessageCardCodes(again, resolveCode).update_data.actions[0].code,
    OFFICIAL_CODE,
  );
  const recording = prepareReplayTimeline(bytes, hintLookup);
  assert.equal(recording.frames[0].decodeShuffleUpdates(), undefined);
  assert.equal(recording.hasPossibleReleasedCard, false);
});

test("an empty local chain query survives decoding without adding a solve frame", () => {
  const bytes = writeYrp3dPackets([
    { type: 72, payload: Uint8Array.of(1) },
    { type: 3, payload: new Uint8Array() },
    { type: 74, payload: new Uint8Array() },
  ]).slice().buffer;
  const { frames } = prepareReplayTimeline(
    bytes,
    hintLookup,
    new Map([[1, []]]),
  );
  assert.equal(frames.length, 3);
  assert.equal(frames[0].chainSources, undefined);
  assert.deepEqual(frames[1].chainSources, []);
  assert.equal(frames[2].decode().gameMsg, "chain_end");
});

test("place hints preserve hidden cards, low card passwords and system strings", () => {
  const place = new wire.YGOProMsgSelectPlace()
    .fromPartial({ player: 0, count: 1, flag: 0xfffffcff })
    .toPayload();
  for (const [code, withPlace, whenTruncated] of [
    [-1, true, true], // Face-down card placed by the opponent.
    [483, true, true],
    [505, false, false],
    [777, true, false], // Both the card and a system string exist in this fixture.
  ] as const) {
    const hint = new wire.YGOProMsgHint()
      .fromPartial({ type: 3, player: 0, desc: code })
      .toPayload();
    for (const messages of [[hint, place], [hint]]) {
      const bytes = writeYrp3dPackets(
        messages.map((message) => ({
          type: message[0],
          payload: message.subarray(1),
        })),
      ).slice().buffer;
      const timeline = prepareReplayTimeline(bytes, hintLookup);
      assert.equal(timeline.hasPossibleReleasedCard, false);
      assert.equal(
        timeline.frames[0].decode().hint.selectPlace,
        messages.length === 2 ? withPlace : whenTruncated,
      );
    }
  }
});

test("intervening turns and opposing prompts expire an auto-placement hint", () => {
  const hint = new wire.YGOProMsgHint()
    .fromPartial({ type: 3, player: 1, desc: OLD_CODE })
    .toPayload();
  const announce = (player: number) =>
    new wire.YGOProMsgAnnounceNumber()
      .fromPartial({ player, count: 2, numbers: [1, 2] })
      .toPayload();
  for (const intervening of [
    new wire.YGOProMsgNewTurn().fromPartial({ player: 0 }).toPayload(),
    announce(0),
  ]) {
    const bytes = writeYrp3dPackets(
      [hint, intervening, announce(1)].map((message) => ({
        type: message[0],
        payload: message.subarray(1),
      })),
    ).slice().buffer;
    const timeline = prepareReplayTimeline(bytes, hintLookup);
    assert.equal(timeline.hasPossibleReleasedCard, true);
    const mapped = resolveGameMessageCardCodes(
      timeline.frames[0].decode(),
      resolveCode,
    ).hint;
    assert.equal(mapped.hint_data, OFFICIAL_CODE);
    assert.equal(mapped.selectPlace, true);
  }
});

test("the timeline detects temporary cards without triggering on official draws", () => {
  const officialPacket = new wire.YGOProMsgDraw()
    .fromPartial({ player: 0, count: 1, cards: [OFFICIAL_CODE] })
    .toPayload();
  const officialYrp3d = writeYrp3dPackets([
    { type: officialPacket[0], payload: officialPacket.slice(1) },
  ]).slice().buffer as ArrayBuffer;
  assert.equal(
    prepareReplayTimeline(officialYrp3d, hintLookup).hasPossibleReleasedCard,
    false,
  );

  const tempPacket = new wire.YGOProMsgDraw()
    .fromPartial({ player: 0, count: 1, cards: [OLD_CODE] })
    .toPayload();
  const tempYrp3d = writeYrp3dPackets([
    { type: tempPacket[0], payload: tempPacket.slice(1) },
  ]).slice().buffer as ArrayBuffer;
  assert.equal(
    prepareReplayTimeline(tempYrp3d, hintLookup).hasPossibleReleasedCard,
    true,
  );
});

test("createReleasedCardReader keeps original temporary code and preserves non-zero rule alias", () => {
  const db = new Map<number, { code: number; alias: number; attack: number }>([
    [OFFICIAL_CODE, { code: OFFICIAL_CODE, alias: 0, attack: 3000 }],
    [OFFICIAL_CODE_B, { code: OFFICIAL_CODE_B, alias: 76812113, attack: 2500 }],
  ]);
  const reader = createReleasedCardReader(
    (code: number) => db.get(code) ?? null,
    resolveCode,
  );
  assert.deepEqual(reader(OLD_CODE), {
    code: OLD_CODE,
    alias: OFFICIAL_CODE,
    attack: 3000,
  });
  // 原正式卡自带非 0 规则 alias 时保留原 alias，不被正式卡号覆盖。
  assert.deepEqual(reader(OLD_CODE_B), {
    code: OLD_CODE_B,
    alias: 76812113,
    attack: 2500,
  });
  assert.equal(reader(101305888), null);
});

test("createReleasedCardScriptReader redirects temporary script names to official scripts", () => {
  const scripts = new Map<string, Uint8Array>([
    [
      `./script/c${OFFICIAL_CODE}.lua`,
      new TextEncoder().encode(
        `function c${OFFICIAL_CODE}.initial_effect(c) end`,
      ),
    ],
  ]);
  const reader = createReleasedCardScriptReader(
    (file: string) => scripts.get(file) ?? null,
    resolveCode,
  );
  const loaded = reader(`./script/c${OLD_CODE}.lua`);
  assert.ok(loaded);
  const text = new TextDecoder().decode(loaded);
  assert.match(text, new RegExp(`c${OFFICIAL_CODE}=c${OLD_CODE}`));
  assert.match(text, new RegExp(`c${OFFICIAL_CODE}\\.initial_effect`));
  assert.equal(reader("./script/c101305888.lua"), null);
});
