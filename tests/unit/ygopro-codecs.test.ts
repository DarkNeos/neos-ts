import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import Module from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";
import { readYrp3dPackets } from "ygopro-yrp3d-encode";

const root = fileURLToPath(new URL("../../", import.meta.url));
// 打包适配层，保留项目的路径别名。
const { outputFiles } = await build({
  stdin: {
    contents: `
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

// 基线 d7eb250d 逐包读取字段、枚举与消息名称后按键排序所得摘要，覆盖所有真实录像消息与扩展字段。
const golden = {
  "1": [
    2909,
    "bdbfe40ed5d7f3e250228fd37684031eb4beb0d75b20ddb490219236ba917104",
  ],
  "2": [
    2036,
    "3a5e23c958a04024173f1f5581e6fdb99f3b9edfde426a2abc4ecc39de6df630",
  ],
  "3": [
    1357,
    "9c4966fd5789c31861694e23c5964aab532dba11a634d7b89d90d04e49ec0955",
  ],
  "4": [
    2173,
    "159b007dc6655772bd9bf9910a0e07aee35e5d951631067705ae5b474cbf931c",
  ],
  "5": [
    2946,
    "290516a85452062452522c97c7b3ab2b95cedf6a66f074ecc9da8e547914a184",
  ],
  "6": [
    3087,
    "93af3ad481232de282ac80ef90cf6c2d189c08883a95b5c84af9dd41fc650f23",
  ],
  "minimal-duel": [
    2,
    "c467ac17d8227409e8de0cca05c63cb7e58d9f84126414f4b8a34ed9639315f6",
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
  const attachment = new YgoProPacket(5, 23, Uint8Array.of(1, 2, 3, 4));
  replayStore.record(start);
  replayStore.record(attachment);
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
