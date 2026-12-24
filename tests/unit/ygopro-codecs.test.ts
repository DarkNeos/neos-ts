import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import Module from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import * as wire from "ygopro-msg-encode";
import { readYrp3dPackets } from "ygopro-yrp3d-encode";

import { kashtiraReveals } from "../helpers/kashtira.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
// 打包适配层，保留项目的路径别名。
const { outputFiles } = await build({
  stdin: {
    contents: `
      export { splitCoreMessages,requiresCoreResponse } from "./src/api/ocgcore/coreMessages";
      export { isDeclarable } from "./src/common";
      export { adaptStoc } from "./src/api/ocgcore/ocgAdapter/adapter";
      export { encodeCtos } from "./src/api/ocgcore/ocgAdapter/encodeCtos";
      export { YgoProPacket } from "./src/api/ocgcore/ocgAdapter/packet";
      export { ygopro } from "./src/api/ocgcore/protocol";
      export { replayStore } from "./src/stores/replayStore";
      export { Forbidden } from "./src/api/forbiddens";
      export { banlistStore } from "./src/stores/banlistStore";
    `,
    resolveDir: root,
    loader: "ts",
  },
  alias: { "@": path.join(root, "src") },
  plugins: [
    {
      name: "buffer-import",
      setup(builder) {
        builder.onResolve({ filter: /^@\/infra$/ }, () => ({
          path: path.join(root, "src/infra/buffer.ts"),
        }));
        // Node 测试不启动 Worker，由浏览器回归验证 Vite 生成的入口。
        builder.onResolve({ filter: /\?worker&url$/ }, ({ path }) => ({
          path,
          namespace: "worker-url",
        }));
        builder.onLoad({ filter: /.*/, namespace: "worker-url" }, () => ({
          contents: 'export default "replayYrp.worker.js";',
        }));
      },
    },
  ],
  bundle: true,
  packages: "external",
  platform: "node",
  format: "cjs",
  write: false,
});
const filename = path.join(root, ".codec-unit.cjs");
const module = new Module(filename);
module.filename = filename;
module.paths = Module._nodeModulePaths(root);
module._compile(outputFiles![0].text, filename);
const {
  splitCoreMessages,
  requiresCoreResponse,
  isDeclarable,
  adaptStoc,
  encodeCtos,
  YgoProPacket,
  ygopro,
  replayStore,
  Forbidden,
  banlistStore,
} = module.exports;

// Compare all field values independently of object insertion order.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value instanceof Map) return Object.fromEntries(value);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  }
  return value;
}
test("decodes final battle positions, stats, direct attacks, damage steps and LP cost source", () => {
  const i32 = (value: number) => {
    const bytes = Buffer.alloc(4);
    bytes.writeInt32LE(value);
    return [...bytes];
  };
  const decode = (bytes: number[]) =>
    adaptStoc(new YgoProPacket(bytes.length + 1, 1, Uint8Array.from(bytes)))
      .stoc_game_msg;
  const message = decode([
    111,
    0,
    4,
    3,
    1,
    ...i32(3100),
    ...i32(2100),
    1,
    1,
    4,
    5,
    4,
    ...i32(1800),
    ...i32(2800),
    0,
  ]);
  assert.equal(message.duelEvent.kind, "battle");
  assert.deepEqual(message.duelEvent.attacker, {
    location: new ygopro.CardLocation({
      controller: 0,
      zone: ygopro.CardZone.MZONE,
      sequence: 3,
      is_overlay: false,
      position: ygopro.CardPosition.FACEUP_ATTACK,
    }),
    attack: 3100,
    defense: 2100,
    battleState: 1,
  });
  assert.equal(message.duelEvent.defender.location.sequence, 5);
  assert.equal(
    message.duelEvent.defender.location.position,
    ygopro.CardPosition.FACEUP_DEFENSE,
  );
  assert.equal(message.duelEvent.defender.defense, 2800);
  assert.equal(message.duelEvent.defender.battleState, 0);
  assert.equal(
    decode([
      111,
      0,
      4,
      3,
      1,
      ...i32(3100),
      ...i32(2100),
      1,
      0,
      0,
      0,
      0,
      ...i32(0),
      ...i32(0),
      0,
    ]).duelEvent.defender,
    undefined,
  );
  assert.deepEqual(decode([113]).duelEvent, {
    kind: "damage-step",
    start: true,
  });
  assert.deepEqual(decode([114]).duelEvent, {
    kind: "damage-step",
    start: false,
  });
  const cost = decode([100, 1, ...i32(800)]);
  assert.equal(cost.hpSource, "cost");
  assert.equal(cost.update_hp.player, 1);
  assert.equal(cost.update_hp.value, 800);
  assert.equal(decode([91, 1, ...i32(800)]).hpSource, undefined);
  assert.equal(
    decode([92, 1, ...i32(800)]).update_hp.type_,
    ygopro.StocGameMessage.MsgUpdateHp.ActionType.RECOVER,
  );
});

// 逐字段比较 d7eb250d 基线后更新摘要。仅 8 条 START 增加规则/视角，383 条 CHAINING 增加发动位置、描述和序号。
const golden = {
  "1": [
    2909,
    "8a6ebbe9b36d785ec0cb2c5b11be499293de87ef35f311a409b4304ccc5fd594",
  ],
  "2": [
    2036,
    "0e6bbbc43eeb3aa88171949e2a7f5e6a37ae9732c1ba71df644edcaa3d55b38c",
  ],
  "3": [
    1357,
    "8747d271c32b12dbfc3bec7cf7d1b1de2212b0346b94508d89b27ad9343bd7ef",
  ],
  "4": [
    2173,
    "6c25d2811d8c8463e372280c21b1944d871d6b8bd58b220f496facffcd8f4fea",
  ],
  "5": [
    2946,
    "0e57e32cd3fc903c4cb7a684e5230bc3a486f9a5bd86759c5644693182e9a13a",
  ],
  "6": [
    3087,
    "f9d78cdc66f7fb8c92e0988fa2bbbd68b4ab7e6055c8c242a55ed2300333a323",
  ],
  "minimal-duel": [
    2,
    "3265a3743d9f5e530d21c3663359e9947c5a75a9c56801b06aba0b915f6d5fbf",
  ],
};
for (const [name, [expectedCount, expectedHash]] of Object.entries(golden)) {
  test(`preserves every decoded business message from replay ${name}`, () => {
    const packets = readYrp3dPackets(
      readFileSync(
        path.join(root, "tests/e2e/fixtures/replays", name, "replay.yrp3d"),
      ),
    );
    const hash = createHash("sha256");
    let count = 0;
    for (const { type, payload } of packets) {
      if (type === 231) continue;
      const bytes = Uint8Array.from([type, ...payload]);
      const message = adaptStoc(
        new YgoProPacket(bytes.length + 1, 1, bytes),
      ).stoc_game_msg;
      hash.update(JSON.stringify(canonical(message)));
      hash.update("\n");
      count++;
    }
    assert.equal(count, expectedCount);
    assert.equal(hash.digest("hex"), expectedHash);
  });
}

test("preserves card hints, player hints and distinct chain results through the network adapter", () => {
  const i32 = (value: number) => {
    const bytes = Buffer.alloc(4);
    bytes.writeInt32LE(value);
    return [...bytes];
  };
  const decode = (bytes: number[]) =>
    adaptStoc(new YgoProPacket(bytes.length + 1, 1, Uint8Array.from(bytes)))
      .stoc_game_msg;
  const card = decode([160, 1, 0x84, 2, 3, 6, ...i32(16000016)]);
  assert.deepEqual(card.duelEvent, {
    kind: "card-hint",
    type: 6,
    value: 16000016,
    location: new ygopro.CardLocation({
      controller: 1,
      zone: ygopro.CardZone.MZONE,
      sequence: 2,
      is_overlay: true,
      overlay_sequence: 3,
    }),
  });
  for (const type of [6, 7]) {
    const player = decode([165, 1, type, ...i32(38723936)]);
    assert.deepEqual(player.duelEvent, {
      kind: "player-hint",
      player: 1,
      type,
      value: 38723936,
    });
  }
  for (const [command, result] of [
    [75, "activation"],
    [76, "effect"],
  ] as const) {
    assert.deepEqual(decode([command, 2]).duelEvent, {
      kind: "chain-result",
      index: 2,
      result,
    });
  }
  for (const [command, stage] of [
    [71, "built"],
    [72, "solving"],
  ] as const) {
    assert.deepEqual(decode([command, 2]).duelEvent, {
      kind: "chain-stage",
      index: 2,
      stage,
    });
  }
  assert.equal(decode([74]).gameMsg, "chain_end");
});

test("offers Illusion in race declarations when the server allows it", () => {
  const bytes = Uint8Array.of(140, 0, 1, 0, 0, 0, 2);
  const message = adaptStoc(
    new YgoProPacket(bytes.length + 1, 1, bytes),
  ).stoc_game_msg;
  assert.equal(message.gameMsg, "announce");
  assert.deepEqual(
    message.announce.options.map((option: any) => [
      option.code,
      option.response,
    ]),
    [[25, 0x2000000]],
  );
});

test("encodes deck counts, duplicates and section order with an exact network length", () => {
  const bytes = encodeCtos({
    msg: "ctos_update_deck",
    ctos_update_deck: {
      main: [10, 20, 10],
      extra: [30],
      side: [40],
    },
  });
  assert.equal(
    new DataView(bytes.buffer, bytes.byteOffset).getUint16(0, true),
    bytes.length - 2,
  );
  assert.equal(bytes[2], 2);
  const view = new DataView(
    bytes.buffer,
    bytes.byteOffset + 3,
    bytes.length - 3,
  );
  assert.deepEqual(
    Array.from({ length: view.byteLength / 4 }, (_, i) =>
      view.getUint32(i * 4, true),
    ),
    [4, 1, 10, 20, 10, 30, 40],
  );
});

test("preserves server hand values and unknown input", () => {
  for (const [hand, expected] of [
    [ygopro.HandType.SCISSORS, 1],
    [ygopro.HandType.ROCK, 2],
    [ygopro.HandType.PAPER, 3],
    [ygopro.HandType.UNKNOWN, 0],
  ]) {
    const bytes = encodeCtos({
      msg: "ctos_hand_result",
      ctos_hand_result: { hand },
    });
    assert.deepEqual([...bytes], [2, 0, 3, expected]);
  }
});

test("uses all 20 UTF-16 code units of the join password field", () => {
  const fullPassword = "房".repeat(18) + "🃏";
  for (const passwd of [fullPassword, fullPassword + "尾"]) {
    const frame = Buffer.from(
      encodeCtos({
        msg: "ctos_join_game",
        ctos_join_game: { version: 0x1352, gameid: 17, passwd },
      }),
    );
    assert.equal(frame.readUInt16LE(0), 49);
    assert.deepEqual(frame.subarray(11), Buffer.from(fullPassword, "utf16le"));
  }
});

test("preserves handshake and player response frames from d7eb250d", () => {
  const samples = [
    [
      { msg: "ctos_player_info", ctos_player_info: { name: "甲A" } },
      "29001032754100000000000000000000000000000000000000000000000000000000000000000000000000",
    ],
    [
      {
        msg: "ctos_join_game",
        ctos_join_game: { version: 0x1352, gameid: 17, passwd: "A房" },
      },
      "310012521300001100000041003f62000000000000000000000000000000000000000000000000000000000000000000000000",
    ],
    [{ msg: "ctos_hs_ready", ctos_hs_ready: {} }, "010022"],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_idle_cmd",
          select_idle_cmd: { code: 0x20003 },
        },
      },
      "05000103000200",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_battle_cmd",
          select_battle_cmd: { selected_cmd: 0x10001 },
        },
      },
      "05000101000100",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_place",
          select_place: {
            player: 0,
            zone: 0,
            sequence: 0,
            places: [
              { player: 1, zone: 2, sequence: 3 },
              { player: 0, zone: 3, sequence: 4 },
            ],
          },
        },
      },
      "070001010403000804",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_multi",
          select_multi: { selected_ptrs: [3, 0, 2] },
        },
      },
      "05000103030002",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_single",
          select_single: { selected_ptr: -1 },
        },
      },
      "050001ffffffff",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_effect_yn",
          select_effect_yn: { selected: true },
        },
      },
      "05000101000000",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_position",
          select_position: { position: 3 },
        },
      },
      "05000108000000",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_option",
          select_option: { code: 0x123 },
        },
      },
      "05000123010000",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_counter_response",
          select_counter_response: { selected_count: [0, 257] },
        },
      },
      "05000100000101",
    ],
    [
      {
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "sort_card",
          sort_card: { sorted_index: [2, 0, 1] },
        },
      },
      "040001020001",
    ],
  ] as const;
  for (const [message, hex] of samples)
    assert.equal(Buffer.from(encodeCtos(message)).toString("hex"), hex);
});

test("a saved replay contains only the written records and retains its embedded YRP", () => {
  replayStore.reset();
  const start = new YgoProPacket(
    19,
    1,
    Uint8Array.from([4, ...new Uint8Array(17)]),
  );
  const backing = Buffer.from([99, 1, 2, 3, 4, 99]);
  const attachment = new YgoProPacket(5, 23, backing.subarray(1, 5));
  replayStore.record(start);
  replayStore.record(attachment);
  // 录像保存有效范围的快照，后续修改网络缓冲区不能改变已录内容。
  backing.fill(0);
  const bytes = Buffer.from(replayStore.encode()[0]);
  assert.equal(bytes.length, 5 + 17 + 5 + 4);
  assert.deepEqual(
    readYrp3dPackets(bytes).map(({ type, payload }) => [type, [...payload]]),
    [
      [4, [...new Uint8Array(17)]],
      [231, [1, 2, 3, 4]],
    ],
  );
  replayStore.reset();
});

function recordRoomPlayer(pos: number, name: string) {
  const payload = Buffer.alloc(41);
  payload.write(name, 0, 40, "utf16le");
  payload[40] = pos;
  replayStore.record(new YgoProPacket(42, 32, payload));
}

function recordGameStart(playerType: number) {
  const payload = new Uint8Array(18);
  payload[0] = 4;
  payload[1] = playerType;
  replayStore.record(new YgoProPacket(19, 1, payload));
}

function savedPlayerNames(buffers: ArrayBuffer[]) {
  return readYrp3dPackets(Buffer.concat(buffers.map((b) => Buffer.from(b))))
    .filter(({ type }) => type === 235)
    .map(({ payload }) => {
      const message = adaptStoc(
        new YgoProPacket(602, 1, Uint8Array.of(235, ...payload)),
      ).stoc_game_msg.sibyl_name;
      return [message.name_0, message.name_1];
    });
}

for (const [seat, playerType, expected] of [
  [0, 0, ["先攻测试者", "后攻测试者"]],
  [0, 1, ["后攻测试者", "先攻测试者"]],
  [1, 0, ["后攻测试者", "先攻测试者"]],
  [1, 1, ["先攻测试者", "后攻测试者"]],
  [7, 0x10, ["先攻测试者", "后攻测试者"]],
  [7, 0x11, ["后攻测试者", "先攻测试者"]],
] as const) {
  test(`saved replay retains names without a server attachment (seat ${seat}, start ${playerType})`, () => {
    replayStore.reset();
    recordRoomPlayer(0, "先攻测试者");
    recordRoomPlayer(1, "后攻测试者");
    replayStore.record(new YgoProPacket(2, 19, Uint8Array.of(0x10 | seat)));
    recordGameStart(playerType);
    replayStore.archive();
    replayStore.reset();
    assert.deepEqual(savedPlayerNames(replayStore.lastReplay.buffers), [
      [...expected],
    ]);
  });
}

test("records both tag teams and their active partners in engine order", () => {
  replayStore.reset();
  const info = new Uint8Array(20);
  info[5] = 2;
  replayStore.record(new YgoProPacket(21, 18, info));
  ["A", "B", "C", "D", "E", "F"].forEach((name, i) =>
    recordRoomPlayer(i, name),
  );
  replayStore.record(new YgoProPacket(2, 19, Uint8Array.of(3)));
  recordGameStart(0);
  const packet = readYrp3dPackets(new Uint8Array(replayStore.encode()[0])).find(
    (p) => p.type === 235,
  )!;
  const names = game(Uint8Array.of(235, ...packet.payload)).sibyl_name;
  assert.deepEqual(
    [
      names.name_0,
      names.name_0_tag,
      names.name_0_c,
      names.name_1,
      names.name_1_tag,
      names.name_1_c,
    ],
    ["C", "D", "C", "A", "B", "B"],
  );
  const swap = Uint8Array.of(161, 1, 0, 0, 0, 0, 0, 0, 0, 0);
  replayStore.record(new YgoProPacket(11, 1, swap));
  const tail = readYrp3dPackets(new Uint8Array(replayStore.encode()[0])).at(
    -1,
  )!;
  const switched = game(Uint8Array.of(tail.type, ...tail.payload)).sibyl_name;
  assert.deepEqual(
    [
      switched.name_0,
      switched.name_0_c,
      switched.name_1,
      switched.name_1_tag,
      switched.name_1_c,
    ],
    ["C", "C", "A", "B", "A"],
  );
  replayStore.reset();
});
test("saved replay snapshots names per game and clears them between rooms", () => {
  replayStore.reset();
  recordRoomPlayer(0, "甲");
  recordRoomPlayer(1, "乙");
  replayStore.record(new YgoProPacket(2, 19, Uint8Array.of(0)));
  recordGameStart(0);
  recordGameStart(1);
  // 后续离开房间不应丢失已经录下的名字。
  replayStore.record(new YgoProPacket(2, 33, Uint8Array.of(0x0b)));
  replayStore.record(new YgoProPacket(2, 33, Uint8Array.of(0x1b)));
  assert.deepEqual(savedPlayerNames(replayStore.encode()), [
    ["甲", "乙"],
    ["乙", "甲"],
  ]);
  assert.deepEqual(
    readYrp3dPackets(new Uint8Array(replayStore.encode()[0])).map(
      (p) => p.type,
    ),
    [4, 235, 4, 235],
  );
  replayStore.reset();
  recordGameStart(0);
  assert.deepEqual(savedPlayerNames(replayStore.encode()), []);
  replayStore.reset();
});

test("saved replay follows room seat changes and replacement players", () => {
  replayStore.reset();
  recordRoomPlayer(0, "甲");
  recordRoomPlayer(1, "乙");
  replayStore.record(new YgoProPacket(2, 19, Uint8Array.of(0)));
  // 通过空席交换位置，本机玩家仍是甲。
  for (const change of [0x02, 0x10, 0x21])
    replayStore.record(new YgoProPacket(2, 33, Uint8Array.of(change)));
  recordGameStart(0);
  replayStore.record(new YgoProPacket(2, 33, Uint8Array.of(0x08)));
  recordRoomPlayer(0, "丙");
  recordGameStart(1);
  assert.deepEqual(savedPlayerNames(replayStore.encode()), [
    ["甲", "乙"],
    ["丙", "甲"],
  ]);
  replayStore.reset();
});

test("parses all banlist sections, resolves aliases, and separates editor and room selection", () => {
  const lists = new Forbidden("ocg");
  lists.load("!Current\n100 0\n200 1\n!Historical\n100 2\n300 1\n");
  assert.equal(lists.items.length, 2);
  const aliasCard = { id: 999, data: { alias: 100 } };
  assert.equal(lists.get(aliasCard), 0);
  const currentHash = lists.items[0].getHash();
  lists.select(lists.key(lists.items[1]));
  assert.equal(lists.get(aliasCard), 2);
  assert.equal(lists.get(aliasCard, currentHash), 0);
  assert.equal(lists.get(aliasCard, 0), undefined);
  const another = new Forbidden("408");
  another.load("!408\n100 1\n");
  assert.equal(another.get(aliasCard), 1);
  assert.equal(lists.get(aliasCard), 2);
  banlistStore.selected.ocg = "removed-table";
  assert.equal(lists.time, "Current");
});

test("separates OCG and TCG options and preferences while keeping room hash lookup across both", () => {
  const lists = new Forbidden("ocg");
  lists.load(
    "!2026.10\n100 0\n!2026.9 TCG\n100 1\n!2026.7\n100 2\n!2026.5 TCG\n100 0\n",
  );
  const ocg = lists.itemsFor("ocg");
  const tcg = lists.itemsFor("tcg");
  assert.deepEqual(
    ocg.map((item: any) => item.name),
    ["2026.10", "2026.7"],
  );
  assert.deepEqual(
    tcg.map((item: any) => item.name),
    ["2026.9 TCG", "2026.5 TCG"],
  );
  const aliasCard = { id: 999, data: { alias: 100 } };
  banlistStore.selected.ocg = "";
  banlistStore.selected.tcg = "";
  assert.equal(lists.get(aliasCard, undefined, "ocg"), 0);
  assert.equal(lists.get(aliasCard, undefined, "tcg"), 1);
  lists.select(lists.key(ocg[1]), "ocg");
  lists.select(lists.key(tcg[1]), "tcg");
  assert.equal(lists.get(aliasCard, undefined, "ocg"), 2);
  assert.equal(lists.get(aliasCard, undefined, "tcg"), 0);
  // 错误环境的表不能覆盖已选项，服务器 hash 则仍能找到任意环境的表。
  lists.select(lists.key(tcg[0]), "ocg");
  assert.equal(lists.get(aliasCard, undefined, "ocg"), 2);
  assert.equal(lists.get(aliasCard, tcg[0].getHash()), 1);
  assert.equal(lists.get(aliasCard, ocg[0].getHash(), "tcg"), 0);
  banlistStore.selected.ocg = lists.key(tcg[0]);
  assert.equal(lists.get(aliasCard, undefined, "ocg"), 0);
});

test("does not fall back to another environment when its banlists are unavailable", () => {
  const lists = new Forbidden("ocg");
  lists.load("!2026.10\n100 0\n");
  assert.deepEqual(lists.itemsFor("tcg"), []);
  assert.equal(lists.selectedFor("tcg"), undefined);
  assert.equal(lists.get({ id: 100, data: {} }, undefined, "tcg"), undefined);
});

const auditRows: {
  family: string;
  id: number;
  name: string;
  layout: string;
  hex: string;
  fields?: Record<string, number | string>;
}[] = JSON.parse(
  readFileSync(path.join(root, "tests/fixtures/upstream-wire.json"), "utf8"),
);
const game = (bytes: Uint8Array) =>
  adaptStoc(new YgoProPacket(bytes.length + 1, 1, bytes)).stoc_game_msg;
for (const family of ["CTOS", "STOC", "MSG"]) {
  test(
    "pins the complete upstream " +
      family +
      " opcode inventory and payload boundaries",
    () => {
      const rows = auditRows.filter((r) => r.family === family);
      assert.equal(rows.length, { CTOS: 19, STOC: 23, MSG: 93 }[family]);
      assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
      for (const { id, name, layout, hex, fields } of rows) {
        const payload = Uint8Array.from(Buffer.from(hex, "hex"));
        const bytes = Uint8Array.from([id, ...payload]);
        const checkFields = (m: unknown) => {
          for (const [path, value] of Object.entries(fields ?? {})) {
            const actual = path.split(".").reduce((x: any, k) => x?.[k], m);
            assert.equal(actual, value, name + "." + path);
          }
        };
        if (family === "MSG") {
          const decoded = game(bytes);
          if (layout === "reserved") {
            assert.equal(decoded.gameMsg, "unimplemented", name);
            continue;
          }
          assert.notEqual(decoded.gameMsg, "unimplemented", name);
          if (id !== 6 && id !== 7) {
            // query packets are length-delimited by the host, never an engine batch
            const next = Uint8Array.of(40, 1);
            const stream = Uint8Array.from([...bytes, ...next]);
            assert.deepEqual(splitCoreMessages(stream), [bytes, next], name);
            if (payload.length)
              assert.throws(
                () => splitCoreMessages(bytes.slice(0, -1)),
                undefined,
                name,
              );
          }
          const Type = wire.YGOProMessages.get(id);
          if (Type) checkFields(new Type().fromPayload(bytes));
          if (Type && ![6, 36].includes(id)) {
            assert.deepEqual(
              new Type().fromPayload(bytes).toPayload(),
              bytes,
              name,
            );
          }
        } else {
          const packet = new YgoProPacket(bytes.length, id, payload);
          const frame = packet.serialize();
          assert.equal(frame[0] + 256 * frame[1], bytes.length, name);
          assert.deepEqual(
            YgoProPacket.deserialize(frame.buffer)[0].exData,
            payload,
            name,
          );
          if (family === "STOC") {
            assert.notEqual(adaptStoc(packet).msg, "none", name);
            // Replay carries a complete file; the dedicated import tests decode the embedded game.
            if (layout === "reserved" || id === 23) continue;
          }
          const Type = (
            family === "STOC" ? wire.YGOProStoc : wire.YGOProCtos
          ).get(id)!;
          checkFields(new Type().fromPayload(payload));
          assert.deepEqual(
            new Type().fromPayload(payload).toFullPayload(),
            frame,
            name,
          );
        }
      }
    },
  );
}

test("same-slot deck moves keep the hidden code on the wire", () => {
  const { move } = game(
    Buffer.from("32000000000001140a0001140a40000000", "hex"),
  );
  assert.equal(move.code, 0);
  assert.deepEqual(move.from, move.to);
  assert.equal(move.to.zone, ygopro.CardZone.DECK);
  assert.equal(move.to.sequence, 20);
  assert.equal(move.to.position, ygopro.CardPosition.FACEDOWN);
});

test("a deck-top confirmation follows a known same-slot move", () => {
  const frames = splitCoreMessages(
    Buffer.from(
      "321e606b020001190a0001190a400000001e00011e606b02000119",
      "hex",
    ),
  );
  assert.equal(frames.length, 2);
  const { move } = game(frames[0]);
  const { confirm_cards } = game(frames[1]);
  assert.equal(move.code, 40591390);
  assert.deepEqual(move.from, move.to);
  assert.equal(move.to.zone, ygopro.CardZone.DECK);
  assert.equal(move.to.position, ygopro.CardPosition.FACEDOWN);
  assert.equal(move.to.sequence, 25);
  assert.equal(confirm_cards.is_decktop, true);
  assert.equal(confirm_cards.cards[0].code, move.code);
  assert.equal(confirm_cards.cards[0].sequence, move.to.sequence);
});

test("Kashtira reveals preserve deck-top and skip-panel flags and candidate indexes", () => {
  for (const { zone, confirm, select, codes, response } of kashtiraReveals) {
    const { confirm_cards } = game(Buffer.from(confirm, "hex"));
    const { select_card } = game(Buffer.from(select, "hex"));
    assert.equal(confirm_cards.is_decktop, zone === "DECK" ? true : undefined);
    assert.equal(confirm_cards.skipPanel, zone === "EXTRA" ? true : undefined);
    assert.deepEqual(
      confirm_cards.cards.map((card: { code: number }) => card.code),
      codes,
    );
    assert.equal(select_card.cards[response].code, codes[2]);
    assert.equal(select_card.cards[response].response, response);
  }
});

test("reads optional places, debug messages, tag counts, chain links and both extra monster zones", () => {
  const decode = (hex: string) =>
    game(Buffer.from(hex.replaceAll(" ", ""), "hex"));
  assert.deepEqual(decode("12 01 00 fbffffff").select_place, {
    player: 1,
    count: 1,
    cancelable: true,
    places: [{ controller: 1, zone: ygopro.CardZone.MZONE, sequence: 2 }],
  });
  assert.equal(decode("a4 0300 e99baa00").text, "雪");
  assert.throws(() => decode("a4 0300 e99baa01"));
  const t = decode("a1 01 22 01 01 02 00000000 2a000000 2b000000 2c000080");
  assert.deepEqual(
    [t.deckCount, t.faceUpExtra, t.hand, t.extra],
    [34, 1, [42, 43], [-2147483604]],
  );
  const f = decode("38 60006000").field_disabled.actions;
  assert.deepEqual(
    f
      .filter((a: any) => a.disabled)
      .map((a: any) => [a.controller, a.sequence]),
    [
      [0, 5],
      [0, 6],
      [1, 5],
      [1, 6],
    ],
  );
  const c = decode("46 2a000000 018402fe 000802 23010000 02").chaining;
  assert.deepEqual(
    [
      c.code,
      c.location.overlay_sequence,
      c.trigger.controller,
      c.trigger.zone,
      c.trigger.sequence,
      c.description,
      c.index,
    ],
    [42, 254, 0, ygopro.CardZone.SZONE, 2, 0x123, 2],
  );
  const a = decode(
    "a2 " + auditRows.find((r) => r.name === "MSG_RELOAD_FIELD")!.hex,
  ).reload_field.actions;
  assert.equal(a.flatMap((p: any) => p.chain_actions).length, 2);
  assert.equal(decode("22 01").gameMsg, "refresh_deck");
  assert.equal(decode("01").gameMsg, "retry");
  assert.equal(decode("2a 01 01 2a000000 014002").confirm_cards.extraTop, true);
  const shuffle = decode(
    "24 04 02 00040108 01040308 00040508 01040608",
  ).shuffle_set_card;
  assert.deepEqual(
    shuffle.from_locations.map((x: any) => x.sequence),
    [1, 3],
  );
  assert.deepEqual(
    shuffle.overlay_locations.map((x: any) => x.sequence),
    [5, 6],
  );

  // card::get_infos writes active flags in order; variable-length arrays carry u32 counts.
  const words = [
    0xefffff, 12345, 0x08020401, 23456, 33, 4, 5, 16, 64, -1, -2, -3, -4, 128,
    0x01010400, 0x08010801, 1, 0x08030401, 2, 42, 43, 1, 0x12340007, 1, 8, 2, 3,
    4, 0x101,
  ];
  const bytes = Buffer.alloc(8 + 4 * words.length);
  bytes.set([7, 1, 4, 2]);
  bytes.writeUInt32LE(bytes.length - 4, 4);
  words.forEach((w, i) => bytes.writeUInt32LE(w >>> 0, 8 + i * 4));
  const card = game(bytes).update_data.actions[0];
  assert.deepEqual(
    [
      card.code,
      card.location.sequence,
      card.alias,
      card.type_,
      card.level,
      card.rank,
      card.attribute,
      card.race,
      card.attack,
      card.defense,
      card.base_attack,
      card.base_defense,
      card.reason,
      card.reason_card,
    ],
    [12345, 2, 23456, 33, 4, 5, 16, 64, -1, -2, -3, -4, 128, 0x01010400],
  );
  assert.deepEqual(
    [
      card.equip_card.sequence,
      card.target_cards[0].sequence,
      card.overlay_cards,
      [...card.counters],
      card.owner,
      card.status,
      card.lscale,
      card.rscale,
      card.link,
      card.linkMarkers,
    ],
    [1, 3, [42, 43], [[7, 0x1234]], 1, 8, 2, 3, 4, 0x101],
  );
  const queries = decode(
    "06 00 04 04000000 08000000 00000000 0c000000 01000000 00000000",
  ).update_data.actions;
  assert.deepEqual(
    queries.map((x: any) => [x.location.sequence, x.clear, x.code]),
    [
      [1, true, 0],
      [2, undefined, 0],
    ],
  );
  assert.equal(requiresCoreResponse(132), true);
  assert.equal(requiresCoreResponse(133), false);
});

test("distinguishes an explicit empty equip address from an omitted query field", () => {
  const action = (hex: string) =>
    game(Buffer.from(hex.replaceAll(" ", ""), "hex")).update_data.actions[0];
  const empty = action("06 00 10 0c000000 00400000 00000000");
  assert.equal(empty.queryFlags, wire.OcgcoreCommonConstants.QUERY_EQUIP_CARD);
  assert.equal(empty.equip_card, undefined);
  const partial = action("07 00 10 00 0c000000 01000000 2a000000");
  assert.equal(partial.queryFlags, wire.OcgcoreCommonConstants.QUERY_CODE);
  assert.equal(partial.equip_card, undefined);
});

test("encodes host-only CTOS messages, bounded chat, and unsigned room errors", () => {
  const c = (value: any) => Buffer.from(encodeCtos(value));
  for (const [cmd, id] of [
    ["ctos_leave_game", 19],
    ["ctos_request_field", 48],
  ])
    assert.deepEqual([...c({ msg: cmd })], [1, 0, id]);
  assert.deepEqual([...c({ msg: "ctos_hs_kick", pos: 3 })], [2, 0, 36, 3]);
  assert.deepEqual(
    [...c({ msg: "ctos_external_address", ip: "192.0.2.1", hostname: "雪" })],
    [9, 0, 23, 192, 0, 2, 1, 0xea, 0x96, 0, 0],
  );
  const create = c({
    msg: "ctos_create_game",
    info: new ygopro.StocJoinGame({
      start_lp: 4321,
      time_limit: 250,
      no_check_deck: true,
    }),
    name: "雪",
    pass: "x",
  });
  assert.equal(create.length, 103);
  assert.equal(create.readInt32LE(15), 4321);
  assert.equal(create.readUInt16LE(21), 250);
  assert.equal(create.readUInt16LE(23), 0x96ea);
  assert.equal(create.readUInt16LE(63), 120);
  const chat = c({
    msg: "ctos_chat",
    ctos_chat: { message: "雪".repeat(256) },
  });
  assert.equal(chat.length, 515);
  assert.equal(chat.readUInt16LE(chat.length - 2), 0);
  assert.equal(
    adaptStoc(new YgoProPacket(9, 2, Buffer.from("020000002a000090", "hex")))
      .stoc_error_msg.error_code,
    0x9000002a,
  );
  assert.deepEqual(
    [
      ...c({
        msg: "ctos_response",
        ctos_response: {
          gameMsgResponse: "select_place",
          select_place: {
            player: 1,
            zone: ygopro.CardZone.EMPTY,
            sequence: 0,
            places: [],
          },
        },
      }),
    ],
    [4, 0, 1, 1, 0, 0],
  );
});

test("matches the core's signed announce-card stack and 64-bit setcode segments", () => {
  const card = {
    id: 123,
    data: { alias: 0, type: 0x21, setcodeExact: "1311673391471722497" },
    text: {},
  };
  assert.equal(isDeclarable(card, [1, 2, 0x40000003]), false);
  assert.equal(isDeclarable(card, [4, 0, 0x40000003, 0x40000007]), true);
  assert.equal(isDeclarable(card, [32, 0x40000102, 32, 0x40000001]), false);
  assert.equal(isDeclarable(card, [0x1234, 0x40000101]), true);
  assert.equal(
    isDeclarable({ ...card, id: 8512558 }, [0x13a, 0x40000101]),
    true,
  );
  assert.equal(isDeclarable({ ...card, data: { alias: 124 } }, [1]), true);
  assert.equal(
    isDeclarable({ ...card, data: { alias: 124, artworkBaseAlias: 5000 } }, [
      1,
    ]),
    false,
  );
  assert.equal(isDeclarable({ ...card, data: { alias: 5000 } }, [1]), false);
  assert.equal(
    isDeclarable({ ...card, id: 1784686, data: { alias: 10000050 } }, [1]),
    true,
  );
});
