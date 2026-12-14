import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";
import JSZip from "jszip";
import initSqlJs from "sql.js";
import * as wire from "ygopro-msg-encode";
import { YGOProYrp } from "ygopro-yrp-encode";
import { readYrp3dPackets, writeYrp3dPackets } from "ygopro-yrp3d-encode";

import { replayFixture } from "../helpers/codecFixtures";
import {
  finishedReplayFixture,
  preReleaseReplayResources,
} from "../helpers/localReplayResources";
import { pauseReplay, writeReplayFixture } from "./helpers/replay";

const OLD_RELEASED_CODE = 101305001;
const OFFICIAL_CODE = 89631139;
const ANNOUNCER_CODE = 46986414;
const ACTIVE_PRE_CODE = 100000001;

const scriptPattern = "**/ygopro-super-pre/data/script/**";
const versionPattern = "**/ygopro-super-pre/data/version.txt";
const changelogPattern =
  "https://ygocdb-mirror.moecube.com/api/v0/idChangelog.jsonp";

let fixture: Awaited<ReturnType<typeof preReleaseReplayResources>>;
let releaseDbWithEffect: Buffer;
let announceScriptsZip: Buffer;

test.beforeAll(async () => {
  fixture = await preReleaseReplayResources();

  // 为正式卡补充效果说明文案，并让 46986414 在测试脚本中作为效果怪兽触发卡名宣言。
  const SQL = await initSqlJs();
  const db = new SQL.Database(
    new Uint8Array(fixture.resources.databases.release),
  );
  db.run("ALTER TABLE texts ADD COLUMN str1 TEXT DEFAULT ''");
  db.run("UPDATE texts SET str1 = '正式版效果文案' WHERE id = ?", [
    OFFICIAL_CODE,
  ]);
  db.run("UPDATE datas SET type = 33 WHERE id = ?", [ANNOUNCER_CODE]);
  db.run("ALTER TABLE texts ADD COLUMN str3 TEXT DEFAULT ''");
  db.run("INSERT INTO datas (id, type) VALUES (38572779, 33)");
  db.run(
    "INSERT INTO texts (id, name, str3) VALUES (38572779, '幻创之混种恐龙', '测试选择效果')",
  );
  releaseDbWithEffect = Buffer.from(db.export());
  db.close();

  const zip = await JSZip.loadAsync(fixture.resources.scripts[0]);
  zip.file(
    `script/c${ANNOUNCER_CODE}.lua`,
    `
function c${ANNOUNCER_CODE}.initial_effect(c)
  local e=Effect.CreateEffect(c)
  e:SetType(2050)
  e:SetRange(1)
  e:SetCode(1040)
  e:SetOperation(function()
    if not ReleasedAnnounceFixtureDone then
      ReleasedAnnounceFixtureDone=true
      local ac=Duel.AnnounceCard(0)
      if ac==${OFFICIAL_CODE} then
        Duel.SetLP(1,7777)
      else
        Duel.SetLP(1,6666)
      end
    end
  end)
  c:RegisterEffect(e)
end
`,
  );
  announceScriptsZip = Buffer.from(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
});

async function setupRoutes(
  page: Page,
  options: {
    changelog?: () => { status?: number; json?: Record<number, number> };
    useAnnounceResources?: boolean;
  } = {},
) {
  let changelogCalls = 0;
  const scriptDownloads: string[] = [];
  const imageUrls: string[] = [];

  await page.route(versionPattern, (route) =>
    route.fulfill({ body: "1791556715\n" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release")
        ? Buffer.from(fixture.resources.databases.preRelease)
        : options.useAnnounceResources
        ? releaseDbWithEffect
        : Buffer.from(fixture.resources.databases.release),
    }),
  );
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [1, 2, 3, 4].map((id) => ({ id: 100000000 + id })) }),
  );
  await page.route("**/api/mdpro3/deck/list?*", (route) =>
    route.fulfill({ json: { code: 0, data: { total: 0, records: [] } } }),
  );
  await page.route("**/script-zip/script.zip", (route) =>
    route.fulfill({
      body: options.useAnnounceResources
        ? announceScriptsZip
        : Buffer.from(fixture.resources.scripts[0]),
    }),
  );
  await page.route(scriptPattern, (route) => {
    const filename = new URL(route.request().url()).pathname.split("/").pop()!;
    scriptDownloads.push(filename);
    const body = fixture.scriptFiles[filename];
    return route.fulfill({ status: body ? 200 : 404, body });
  });
  await page.route(changelogPattern, (route) => {
    changelogCalls++;
    const response = options.changelog?.() ?? {
      json: { [OLD_RELEASED_CODE]: OFFICIAL_CODE },
    };
    return response.status
      ? route.fulfill({ status: response.status })
      : route.fulfill({ json: response.json ?? {} });
  });
  await page.route(/\/\d+\.(webp|jpg)$/, (route) => {
    imageUrls.push(route.request().url());
    return route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="350"><rect width="100%" height="100%" fill="#ac8162"/></svg>',
    });
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "__neo_setting_config__",
      JSON.stringify({ animation: { enabled: false, speed: 0.7 } }),
    ),
  );

  return {
    getChangelogCalls: () => changelogCalls,
    scriptDownloads,
    imageUrls,
  };
}

async function openLocalReplay(page: Page, file: string) {
  await page.goto("/match");
  await page.getByText("录像回放", { exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: "开始回放", exact: true }).click();
  await Promise.race([
    page.waitForURL(/\/duel/, { timeout: 30_000 }),
    page
      .locator(".neos-message-error")
      .waitFor({ state: "visible", timeout: 30_000 })
      .then(async () => {
        throw new Error(await page.locator(".neos-message-error").innerText());
      }),
  ]);
}

function buildFormerPreReleaseYrp(
  baseReplay: ArrayBuffer,
  replaceCode: number,
  withCode: number,
) {
  const yrp = new YGOProYrp().fromYrp(new Uint8Array(baseReplay));
  for (const deck of [yrp.hostDeck, yrp.clientDeck]) {
    if (!deck) continue;
    deck.main = deck.main.map((code) =>
      code === replaceCode ? withCode : code,
    );
  }
  return yrp.toYrp().slice().buffer as ArrayBuffer;
}

test("renders YRP with released former-prerelease cards, coexists with active prerelease cards, and upgrades extracted decks", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const net = await setupRoutes(page);

  // 1) 仅含已转正前超先行卡的 YRP：无需下载超先行 Lua，直接用正式卡重演。
  const officialBase = await finishedReplayFixture(fixture.reference, {
    host: [OFFICIAL_CODE, OFFICIAL_CODE],
  });
  const releasedYrp = buildFormerPreReleaseYrp(
    officialBase,
    OFFICIAL_CODE,
    OLD_RELEASED_CODE,
  );
  const releasedFile = await writeReplayFixture(
    info,
    "former-prerelease.yrp",
    new Uint8Array(releasedYrp),
  );
  await openLocalReplay(page, releasedFile);
  await pauseReplay(page);

  const replayState = await page.evaluate(async () => {
    const { replayStore, cardStore } = await import("/src/stores/index.ts");
    await replayStore.seek(replayStore.total - 1);
    return {
      decks: replayStore.decks.map((deck) => ({
        player: deck.player,
        main: [...deck.main],
      })),
      codes: [
        ...new Set(cardStore.inner.map((card) => card.code).filter(Boolean)),
      ],
    };
  });
  expect(replayState.decks[0].main).toEqual([OFFICIAL_CODE, OFFICIAL_CODE]);
  expect(replayState.codes).toContain(OFFICIAL_CODE);
  expect(replayState.codes).not.toContain(OLD_RELEASED_CODE);
  expect(net.scriptDownloads).toEqual([]);
  expect(net.getChangelogCalls()).toBe(1);

  // 2) 同时包含“已转正前超先行卡”和“仍在超先行阶段的卡”的 YRP：两者互不干扰。
  const mixedBase = await finishedReplayFixture(fixture.reference, {
    host: [ACTIVE_PRE_CODE, OFFICIAL_CODE],
  });
  const mixedYrp = buildFormerPreReleaseYrp(
    mixedBase,
    OFFICIAL_CODE,
    OLD_RELEASED_CODE,
  );
  const mixedResult = await page.evaluate(
    async (bytes) => {
      const { renderLocalReplay } = await import(
        "/src/api/ocgcore/localReplay.ts"
      );
      const { parseYrp3dRecords } = await import("/src/api/ocgcore/replay.ts");
      const result = await renderLocalReplay(new Uint8Array(bytes).buffer);
      const records = parseYrp3dRecords(result.replay!);
      return {
        decks: result.decks.map((deck) => [...deck.main]),
        lpUpdates: records
          .filter((record) => record.func === 94)
          .map(({ data }) => ({
            player: new DataView(data).getUint8(0),
            lp: new DataView(data).getUint32(1, true),
          })),
      };
    },
    [...new Uint8Array(mixedYrp)],
  );
  expect(mixedResult.decks[0]).toEqual([ACTIVE_PRE_CODE, OFFICIAL_CODE]);
  expect(mixedResult.lpUpdates).toContainEqual({ player: 1, lp: 7999 });
  expect(net.scriptDownloads).toContain(`c${ACTIVE_PRE_CODE}.lua`);
  expect(net.scriptDownloads).not.toContain(`c${OLD_RELEASED_CODE}.lua`);
  // 同会话复用已缓存的变更记录，不重复请求。
  expect(net.getChangelogCalls()).toBe(1);
});

test("resolves temporary card codes in MSG_ANNOUNCE_CARD responses even when absent from both decks", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const net = await setupRoutes(page, { useAnnounceResources: true });

  // 构造卡组仅含正式卡 46986414 的录像，首个响应为 MSG_ANNOUNCE_CARD 宣言旧临时卡号 101305001。
  const announceByte = new Uint8Array(4);
  new DataView(announceByte.buffer).setUint32(0, OLD_RELEASED_CODE, true);
  const endTurnByte = new Uint8Array(4);
  new DataView(endTurnByte.buffer).setInt32(0, 7, true);
  const yrp = replayFixture({
    host: [ANNOUNCER_CODE, ANNOUNCER_CODE],
    client: [OFFICIAL_CODE, OFFICIAL_CODE],
    responses: [announceByte, endTurnByte],
  });

  await page.goto("/match");
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
  });
  const rendered = await page.evaluate(
    async (bytes) => {
      const { renderLocalReplay } = await import(
        "/src/api/ocgcore/localReplay.ts"
      );
      const { parseYrp3dRecords } = await import("/src/api/ocgcore/replay.ts");
      const result = await renderLocalReplay(new Uint8Array(bytes).buffer);
      const records = parseYrp3dRecords(result.replay!);
      return records
        .filter((record) => record.func === 94)
        .map(({ data }) => ({
          player: new DataView(data).getUint8(0),
          lp: new DataView(data).getUint32(1, true),
        }));
    },
    [...new Uint8Array(yrp)],
  );
  expect(rendered).toContainEqual({ player: 1, lp: 7777 });
  expect(net.getChangelogCalls()).toBe(1);
});

function replayStart() {
  return new wire.YGOProMsgStart()
    .fromPartial({
      playerType: 0,
      duelRule: 5,
      startLp0: 8000,
      startLp1: 8000,
      player0: { deckCount: 1, extraCount: 0 },
      player1: { deckCount: 1, extraCount: 0 },
    })
    .toPayload();
}

function gamePackets(...messages: Uint8Array[]) {
  return messages.map((bytes) => ({
    type: bytes[0],
    payload: bytes.subarray(1),
  }));
}

test("recovers the same released card on the board and in the replay menu YDK after HTTP 503", async ({
  page,
}, info) => {
  let attempts = 0;
  const net = await setupRoutes(page, {
    changelog: () =>
      ++attempts === 1
        ? { status: 503 }
        : { json: { [OLD_RELEASED_CODE]: OFFICIAL_CODE } },
  });
  const draw = new wire.YGOProMsgDraw()
    .fromPartial({ player: 0, count: 1, cards: [OLD_RELEASED_CODE] })
    .toPayload();
  const file = await writeReplayFixture(
    info,
    "embedded.yrp3d",
    writeYrp3dPackets([
      ...gamePackets(replayStart(), draw),
      {
        type: 231,
        payload: new Uint8Array(
          replayFixture({
            host: [OLD_RELEASED_CODE],
            client: [ANNOUNCER_CODE],
          }),
        ),
      },
    ]),
  );
  await openLocalReplay(page, file);
  expect(
    await page.evaluate(async () =>
      (await import("/src/stores/index.ts")).replayStore.seek(1),
    ),
  ).toBe(true);
  await expect(
    page.locator(
      `[data-testid="duel-card"][data-card-code="${OFFICIAL_CODE}"]`,
    ),
  ).toHaveCount(1);
  await page.getByTestId("replay-extract-decks").click();
  const download = page.waitForEvent("download");
  await page
    .getByTestId("replay-extracted-deck")
    .first()
    .getByRole("button", { name: "导出 YDK" })
    .click();
  const path = info.outputPath("recovered.ydk");
  await (await download).saveAs(path);
  const ydk = await readFile(path, "utf8");
  expect(ydk).toMatch(/^89631139$/m);
  expect(ydk).not.toContain(String(OLD_RELEASED_CODE));
  expect(net.getChangelogCalls()).toBe(2);
});

test("interprets a selection string ID and a place-selection card ID from replay packets", async ({
  page,
}, info) => {
  const net = await setupRoutes(page, { useAnnounceResources: true });
  const hint = (desc: number) =>
    new wire.YGOProMsgHint()
      .fromPartial({ type: 3, player: 0, desc })
      .toPayload();
  const file = await writeReplayFixture(
    info,
    "official-hint.yrp3d",
    writeYrp3dPackets(
      gamePackets(
        replayStart(),
        hint(617164466),
        new wire.YGOProMsgSelectDisField()
          .fromPartial({ player: 0, count: 1, flag: 0xfffffcff })
          .toPayload(),
      ),
    ),
  );
  await openLocalReplay(page, file);
  expect(
    await page.evaluate(async () => {
      const { replayStore, matStore } = await import("/src/stores/index.ts");
      await replayStore.seek(1);
      return matStore.hint.esSelectHint;
    }),
  ).toBe("测试选择效果");
  expect(net.getChangelogCalls()).toBe(0);

  const place = new wire.YGOProMsgSelectPlace()
    .fromPartial({ player: 0, count: 1, flag: 0xfffffcff })
    .toPayload();
  const placeFile = await writeReplayFixture(
    info,
    "place-hint.yrp3d",
    writeYrp3dPackets(
      gamePackets(
        replayStart(),
        hint(OLD_RELEASED_CODE),
        new wire.YGOProMsgWaiting().toPayload(),
        place,
      ),
    ),
  );
  await openLocalReplay(page, placeFile);
  expect(
    await page.evaluate(async () => {
      const { replayStore, matStore } = await import("/src/stores/index.ts");
      await replayStore.seek(1);
      return matStore.hint.code;
    }),
  ).toBe(OFFICIAL_CODE);
  expect(net.getChangelogCalls()).toBe(1);
});

test("recovers unconsumed place hints in truncated recordings and keeps official effect strings offline", async ({
  page,
}, info) => {
  const net = await setupRoutes(page, { useAnnounceResources: true });
  const hint = (desc: number) =>
    new wire.YGOProMsgHint()
      .fromPartial({ type: 3, player: 0, desc })
      .toPayload();
  for (const [value, expected] of [
    [-1, -1], // Hidden card password for a face-down placement.
    [617164466, 617164466],
    [OLD_RELEASED_CODE, OFFICIAL_CODE],
  ]) {
    const file = await writeReplayFixture(
      info,
      `truncated-${value}.yrp3d`,
      writeYrp3dPackets(gamePackets(replayStart(), hint(value))),
    );
    await openLocalReplay(page, file);
    const result = await page.evaluate(async () => {
      const { replayStore, matStore } = await import("/src/stores/index.ts");
      await replayStore.seek(1);
      return {
        code: matStore.hint.code,
        description: matStore.hint.esSelectHint,
      };
    });
    expect(result.code).toBe(expected);
    if (value === 617164466) expect(result.description).toBe("测试选择效果");
    expect(net.getChangelogCalls()).toBe(value === OLD_RELEASED_CODE ? 1 : 0);
  }
});

test("seeks a large official replay using its prepared timeline", async ({
  page,
}, info) => {
  const net = await setupRoutes(page);
  const records = readYrp3dPackets(
    await readFile("tests/e2e/fixtures/replays/2/replay.yrp3d"),
  );
  const sample = writeYrp3dPackets(
    Array.from({ length: 40 }, () => records).flat(),
  );
  const file = await writeReplayFixture(info, "large-official.yrp3d", sample);
  await openLocalReplay(page, file);
  const state = await page.evaluate(async () => {
    const { replayStore } = await import("/src/stores/index.ts");
    const turn = replayStore.turns[0];
    const sought = await replayStore.seek(turn);
    return {
      sought,
      turn,
      index: replayStore.currentIndex,
      total: replayStore.total,
    };
  });
  expect(state.total).toBe(
    records.filter((record) => record.type !== 231).length * 40,
  );
  expect(state.turn).toBeGreaterThan(0);
  expect(state.index).toBe(state.turn);
  expect(state.sought).toBe(true);
  expect(net.getChangelogCalls()).toBe(0);
});

test("plays legacy YRP3D and extracts decks with released former-prerelease cards", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const net = await setupRoutes(page, { useAnnounceResources: true });

  const start = replayStart();
  const draw = new wire.YGOProMsgDraw()
    .fromPartial({
      player: 0,
      count: 1,
      cards: [(0x80000000 | OLD_RELEASED_CODE) >>> 0],
    })
    .toPayload();
  const move = new wire.YGOProMsgMove()
    .fromPartial({
      code: OLD_RELEASED_CODE,
      previous: { controller: 0, location: 2, sequence: 0, position: 1 },
      current: { controller: 0, location: 4, sequence: 0, position: 1 },
      reason: 0,
    })
    .toPayload();
  const hintCode = new wire.YGOProMsgHint()
    .fromPartial({
      type: 8,
      player: 0,
      desc: OLD_RELEASED_CODE,
    })
    .toPayload();
  const hintOp = new wire.YGOProMsgHint()
    .fromPartial({
      type: 4,
      player: 0,
      desc: ((OLD_RELEASED_CODE << 4) | 0) >>> 0,
    })
    .toPayload();
  const embeddedYrp = new Uint8Array(
    replayFixture({
      host: [OLD_RELEASED_CODE, OLD_RELEASED_CODE],
      client: [ANNOUNCER_CODE],
    }),
  );
  const yrp3d = writeYrp3dPackets([
    { type: start[0], payload: start.slice(1) },
    { type: draw[0], payload: draw.slice(1) },
    { type: move[0], payload: move.slice(1) },
    { type: hintCode[0], payload: hintCode.slice(1) },
    { type: hintOp[0], payload: hintOp.slice(1) },
    { type: 231, payload: embeddedYrp },
  ]).slice().buffer as ArrayBuffer;

  const file = await writeReplayFixture(
    info,
    "legacy-former-prerelease.yrp3d",
    new Uint8Array(yrp3d),
  );

  // 1) 单独提取卡组时自动替换为正式卡号。
  await page.goto("/match");
  await page.getByText("录像回放", { exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: "提取卡组", exact: true }).click();
  await expect(page.getByTestId("replay-extracted-deck")).toHaveCount(2);
  const extractedDecks = await page.evaluate(async () => {
    const { replayStore } = await import("/src/stores/index.ts");
    return replayStore.decks.map((deck) => [...deck.main]);
  });
  expect(extractedDecks[0]).toEqual([OFFICIAL_CODE, OFFICIAL_CODE]);

  // 2) 直接播放旧 YRP3D：场上卡号、卡图、宣言历史与效果说明均解析为正式卡。
  await openLocalReplay(page, file);
  await pauseReplay(page);
  const playback = await page.evaluate(async () => {
    const { replayStore, cardStore, historyStore } = await import(
      "/src/stores/index.ts"
    );
    await replayStore.seek(replayStore.total - 1);
    return {
      fieldCards: cardStore.inner
        .filter((card) => card.code > 0)
        .map((card) => ({ code: card.code, name: card.meta.text.name })),
      hints: historyStore.historys
        .filter((item) => item.text)
        .map((item) => ({ card: item.card, text: item.text })),
    };
  });
  expect(playback.fieldCards).toEqual([
    { code: OFFICIAL_CODE, name: "青眼白龙" },
  ]);
  expect(playback.hints).toContainEqual({
    card: OFFICIAL_CODE,
    text: "宣言卡名：青眼白龙",
  });
  expect(playback.hints).toContainEqual({
    card: 0,
    text: "选择效果：正式版效果文案",
  });
  await expect
    .poll(() =>
      net.imageUrls.some((url) => url.endsWith(`/${OFFICIAL_CODE}.webp`)),
    )
    .toBe(true);
  expect(
    net.imageUrls.some((url) => url.includes(String(OLD_RELEASED_CODE))),
  ).toBe(false);
});

test("official replays make zero changelog requests and failed lookups recover on retry", async ({
  page,
}) => {
  test.setTimeout(120_000);
  let offline = true;
  const net = await setupRoutes(page, {
    changelog: () =>
      offline
        ? { status: 503 }
        : { json: { [OLD_RELEASED_CODE]: OFFICIAL_CODE } },
  });

  await page.goto("/match");
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
  });

  const officialBase = await finishedReplayFixture(fixture.reference, {
    host: [OFFICIAL_CODE, OFFICIAL_CODE],
  });
  const officialRes = await page.evaluate(
    async (bytes) => {
      const { renderLocalReplay } = await import(
        "/src/api/ocgcore/localReplay.ts"
      );
      const { extractReplayDecks } = await import(
        "/src/api/ocgcore/replayDecks.ts"
      );
      await extractReplayDecks(new Uint8Array(bytes).buffer);
      const rendered = await renderLocalReplay(new Uint8Array(bytes).buffer);
      return Boolean(rendered.replay);
    },
    [...new Uint8Array(officialBase)],
  );
  expect(officialRes).toBe(true);
  expect(net.getChangelogCalls()).toBe(0);

  // 含旧临时卡号时首次 503 失败报错缺卡，恢复网络后重试即可成功。
  const formerYrp = buildFormerPreReleaseYrp(
    officialBase,
    OFFICIAL_CODE,
    OLD_RELEASED_CODE,
  );
  const tryRender = () =>
    page.evaluate(
      async (bytes) => {
        const { renderLocalReplay } = await import(
          "/src/api/ocgcore/localReplay.ts"
        );
        try {
          const result = await renderLocalReplay(new Uint8Array(bytes).buffer);
          return { error: "", main: result.decks[0]?.main ?? [] };
        } catch (error) {
          return { error: (error as Error).message, main: [] };
        }
      },
      [...new Uint8Array(formerYrp)],
    );

  const failed = await tryRender();
  expect(failed.error).toContain(String(OLD_RELEASED_CODE));
  expect(net.getChangelogCalls()).toBe(1);

  offline = false;
  const recovered = await tryRender();
  expect(recovered.error).toBe("");
  expect(recovered.main).toEqual([OFFICIAL_CODE, OFFICIAL_CODE]);
  expect(net.getChangelogCalls()).toBe(2);
});

test("preserves LOCATION_DECK code sort order when temporary card IDs map to smaller official IDs", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // 临时卡号 101305002 (> 89631139) 转正后变为 46986414 (< 89631139)。
  // 录制时 LOCATION_DECK 候选按原卡号降序排为 [101305002, 89631139]，响应 0100 选择索引 0。
  const SMALLER_OLD_CODE = 101305002;
  const SEARCHER_CODE = 55550001;

  const SQL = await initSqlJs();
  const db = new SQL.Database(
    new Uint8Array(fixture.resources.databases.release),
  );
  db.run("INSERT INTO datas VALUES (?, 3, 0, 0, 33, 1000, 1000, 4, 1, 1, 0)", [
    SEARCHER_CODE,
  ]);
  db.run("INSERT INTO texts VALUES (?, '排序校验怪兽', '')", [SEARCHER_CODE]);
  const sortDb = Buffer.from(db.export());
  db.close();

  const zip = await JSZip.loadAsync(fixture.resources.scripts[0]);
  zip.file(
    `script/c${SEARCHER_CODE}.lua`,
    `
function c${SEARCHER_CODE}.initial_effect(c)
  local e=Effect.CreateEffect(c)
  e:SetType(2050)
  e:SetRange(1)
  e:SetCode(1040)
  e:SetOperation(function()
    if not SortFixtureDone then
      SortFixtureDone=true
      local g=Duel.SelectMatchingCard(0,function(tc) return tc:IsCode(${OFFICIAL_CODE}) or tc:IsCode(${ANNOUNCER_CODE}) end,0,1,0,1,1,nil)
      if g:GetFirst():IsCode(${ANNOUNCER_CODE}) then
        Duel.SetLP(1,7654)
      else
        Duel.SetLP(1,1111)
      end
    end
  end)
  c:RegisterEffect(e)
end
`,
  );
  const sortZip = Buffer.from(await zip.generateAsync({ type: "arraybuffer" }));

  await setupRoutes(page, {
    changelog: () => ({ json: { [SMALLER_OLD_CODE]: ANNOUNCER_CODE } }),
  });
  await page.route(/cards\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: sortDb }),
  );
  await page.route("**/script-zip/script.zip", (route) =>
    route.fulfill({ body: sortZip }),
  );

  // 响应 0100 表示选择 LOCATION_DECK 排序列表中的第 1 项（索引 0，即 101305002 -> 46986414）。
  const pickFirst = Uint8Array.of(1, 0);
  const endTurn = new Uint8Array(4);
  new DataView(endTurn.buffer).setInt32(0, 7, true);
  const yrp = replayFixture({
    host: [SEARCHER_CODE, OFFICIAL_CODE, SMALLER_OLD_CODE],
    client: [OFFICIAL_CODE, OFFICIAL_CODE],
    responses: [pickFirst, endTurn],
  });

  await page.goto("/match");
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
  });
  const lpUpdates = await page.evaluate(
    async (bytes) => {
      const { renderLocalReplay } = await import(
        "/src/api/ocgcore/localReplay.ts"
      );
      const { parseYrp3dRecords } = await import("/src/api/ocgcore/replay.ts");
      const result = await renderLocalReplay(new Uint8Array(bytes).buffer);
      return parseYrp3dRecords(result.replay!)
        .filter((record) => record.func === 94)
        .map(({ data }) => ({
          player: new DataView(data).getUint8(0),
          lp: new DataView(data).getUint32(1, true),
        }));
    },
    [...new Uint8Array(yrp)],
  );
  expect(lpUpdates).toContainEqual({ player: 1, lp: 7654 });
});
