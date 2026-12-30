import { expect, test } from "@playwright/test";

import { expectCardFace } from "./helpers/card-geometry";
import { returningDeckEditor } from "./helpers/deckTour";
import { readYdkDeck } from "./helpers/live";
import { mockLobbyResources } from "./helpers/lobbyResources";
import {
  advanceReplayTo,
  buildReplayRecord,
  pauseReplay,
  ReplayAdvanceFlag,
  uploadReplay,
  writeReplayFixture,
  snapshotDuelDom,
} from "./helpers/replay";
import { serverReplayPayload } from "./helpers/serverReplay";

const combine = (records: Uint8Array[]) =>
  Uint8Array.from(records.flatMap((record) => [...record]));
const start = () => {
  const data = new Uint8Array(17);
  const view = new DataView(data.buffer);
  view.setInt32(1, 8000, true);
  view.setInt32(5, 8000, true);
  view.setInt16(9, 3, true);
  view.setInt16(11, 1, true);
  view.setInt16(13, 3, true);
  view.setInt16(15, 1, true);
  return buildReplayRecord(4, data);
};
const damage = (value: number) => {
  const data = new Uint8Array(5);
  new DataView(data.buffer).setUint32(1, value, true);
  return buildReplayRecord(91, data);
};
const move = () => {
  const data = new Uint8Array(16);
  const view = new DataView(data.buffer);
  view.setUint32(0, 46986414, true);
  data.set([0, 1, 2, 2, 0, 4, 2, 1], 4);
  return buildReplayRecord(50, data);
};
const sequence = () =>
  combine([
    start(),
    buildReplayRecord(40, Uint8Array.of(0)),
    move(),
    damage(1200),
    buildReplayRecord(40, Uint8Array.of(1)),
    damage(400),
    buildReplayRecord(5, Uint8Array.of(0, 0)),
  ]);

test("rewinds the action currently on screen while its animation is still running", async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "__neo_setting_config__",
      JSON.stringify({ animation: { enabled: true, speed: 0 } }),
    ),
  );
  const file = await writeReplayFixture(
    info,
    "rewind-moving-card.yrp3d",
    sequence(),
  );
  await uploadReplay(page, file);
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.NEW_TURN);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "1",
  );
  await page.getByTestId("replay-advance").click();
  // 区域已经改变、落场动画尚未结束，此时上一步应回到本回合开始。
  await page.waitForFunction(() => {
    const card = document.querySelector<HTMLElement>(
      '[data-testid="duel-card"][data-card-code="46986414"][data-card-zone="MZONE"]',
    );
    if (!card) return false;
    document
      .querySelector<HTMLButtonElement>('[data-testid="replay-previous"]')!
      .click();
    return true;
  });
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "1",
  );
  await expect(page.getByRole("button", { name: /第 1 回合/ })).toBeVisible();
});

test("restores the rendered board immediately when rewinding or swapping during playback", async ({
  page,
}, info) => {
  const file = await writeReplayFixture(
    info,
    "animated-navigation.yrp3d",
    sequence(),
  );
  await uploadReplay(page, file);
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  const card = page.locator(
    '[data-testid="duel-card"][data-card-code="46986414"]',
  );
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "2",
  );
  await expect(page.getByTestId("replay-advance")).toBeEnabled();
  await expect(card).toHaveCSS("height", "120px");
  const before = await card.evaluate((e) => ({
    transform: e.style.transform,
    height: getComputedStyle(e).height,
  }));
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_HP);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "3",
  );
  await page.getByTestId("replay-previous").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  expect(
    await card.evaluate((e) => ({
      transform: e.style.transform,
      height: getComputedStyle(e).height,
    })),
  ).toEqual(before);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "2",
  );

  // 在消息执行和动画尚未结束时切换，仍应停在点击时的进度。
  await page.getByTestId("replay-toggle").click();
  const index = await page.evaluate(() => {
    const toggle = document.querySelector('[data-testid="replay-toggle"]')!;
    const index = toggle.getAttribute("data-replay-index");
    document
      .querySelector<HTMLButtonElement>('[data-testid="replay-swap"]')!
      .click();
    return index;
  });
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    index!,
  );
  expect(
    await card.evaluate((e) => ({
      transform: e.style.transform,
      height: getComputedStyle(e).height,
    })),
  ).toEqual({
    transform: "translate(0px, -130px) rotateX(0deg) rotateZ(180deg) scale(1)",
    height: "120px",
  });
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-paused",
    "true",
  );
});

test("finishes seeking only after the restored board is drawn at a low frame rate", async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => callback(performance.now()), 100);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  const file = await writeReplayFixture(
    info,
    "rewind-slow-render.yrp3d",
    sequence(),
  );
  await uploadReplay(page, file);
  await pauseReplay(page);
  await page.getByTestId("replay-restart").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "0",
  );
  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "2",
  );
  await expect(page.getByTestId("replay-advance")).toBeEnabled();
  const before = await page
    .locator('[data-testid="duel-card"][data-card-code="46986414"]')
    .evaluate((card) => ({
      transform: card.style.transform,
      height: getComputedStyle(card).height,
    }));
  for (let attempt = 0; attempt < 3; attempt++) {
    await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_HP);
    await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
      "data-replay-index",
      "3",
    );
    await expect(page.getByTestId("replay-advance")).toBeEnabled();
    // 在播放器宣布定位完成的同一时刻检查，不能靠等待样式最终正确掩盖空场面。
    const restored = await page.evaluate(async () => {
      const { replayStore } = await import("/src/stores/index.ts");
      if (!(await replayStore.previous())) throw new Error("录像定位未完成");
      const card = document.querySelector<HTMLElement>(
        '[data-testid="duel-card"][data-card-code="46986414"]',
      );
      return card
        ? {
            transform: card.style.transform,
            height: getComputedStyle(card).height,
          }
        : null;
    });
    expect(restored).toEqual(before);
  }
});

// 覆盖真实消息重建、继续步进、换视角以及 EOF 后回退。
test("rewinds to an identical board and continues after seeking and replay end", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "__neo_setting_config__",
      JSON.stringify({ animation: { enabled: false, speed: 0.7 } }),
    ),
  );
  const file = await writeReplayFixture(info, "rewind.yrp3d", sequence());
  await uploadReplay(page, file);
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expect(
    page.locator('[data-testid="duel-card"][data-card-code="46986414"]'),
  ).toHaveCount(1);
  const before = await snapshotDuelDom(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_HP);
  await expect(
    page.locator('[data-testid="duel-player-life"][data-player="me"]'),
  ).toHaveAttribute("data-life", "6800");
  await page.getByTestId("replay-previous").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect.poll(() => snapshotDuelDom(page)).toEqual(before);
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_HP);
  await expect(
    page.locator('[data-testid="duel-player-life"][data-player="me"]'),
  ).toHaveAttribute("data-life", "6800");
  await page.getByTestId("replay-swap").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect(
    page.locator('[data-testid="duel-player-life"][data-player="op"]'),
  ).toHaveAttribute("data-life", "6800");
  await page.getByTestId("replay-next-turn").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "4",
  );
  await page.getByTestId("replay-toggle").click();
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await page.getByRole("button", { name: "继续查看" }).click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-ended",
    "true",
  );
  await page.getByTestId("replay-previous").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "5",
  );
  await page.getByTestId("replay-restart").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "0",
  );
  await expect(page.getByTestId("replay-previous")).toBeDisabled();
  await page.getByTestId("duel-leave").click();
  await expect(page).toHaveURL(/\/match/);
  expect(errors).toEqual([]);
});

function embeddedDecks(compressed: boolean) {
  return buildReplayRecord(231, serverReplayPayload(compressed));
}

for (const compressed of [false, true])
  test(`extracts both embedded decks including duplicates (${
    compressed ? "LZMA" : "raw"
  })`, async ({ page }, info) => {
    await page.goto("/match");
    const data = combine([start(), embeddedDecks(compressed)]);
    const extracted = await page.evaluate(
      async (bytes) => {
        const { extractReplayDecks } = await import(
          "/src/api/ocgcore/replayDecks.ts"
        );
        return extractReplayDecks(Uint8Array.from(bytes).buffer);
      },
      [...data],
    );
    expect(extracted).toHaveLength(2);
    expect(extracted[0]).toMatchObject({
      player: "Alpha",
      complete: true,
      main: [46986414, 46986414, 89631139],
      extra: [23995346],
      side: [],
    });
    expect(extracted[1]).toMatchObject({
      player: "Beta",
      complete: true,
      main: [15025844, 89631139, 15025844],
    });
  });

test("does not infer decks from visible cards and rejects malformed records", async ({
  page,
}) => {
  await page.goto("/match");
  const result = await page.evaluate(
    async (bytes) => {
      const { extractReplayDecks } = await import(
        "/src/api/ocgcore/replayDecks.ts"
      );
      const decks = await extractReplayDecks(Uint8Array.from(bytes).buffer);
      let rejected = false;
      try {
        await extractReplayDecks(
          new Uint8Array([4, 255, 255, 255, 255]).buffer,
        );
      } catch {
        rejected = true;
      }
      return { decks, rejected };
    },
    [...sequence()],
  );
  expect(result.rejected).toBe(true);
  expect(result.decks).toEqual([]);
});

test("keeps the game number when a preceding game has no server deck data", async ({
  page,
}) => {
  await page.goto("/match");
  const result = await page.evaluate(
    async (bytes) => {
      const { extractReplayDecks } = await import(
        "/src/api/ocgcore/replayDecks.ts"
      );
      return extractReplayDecks(Uint8Array.from(bytes).buffer);
    },
    [...combine([sequence(), sequence(), embeddedDecks(true)])],
  );
  expect(result).toHaveLength(2);
  expect(result.every((deck) => deck.game === 2 && deck.complete)).toBe(true);
});

test("parses large server replay packets and rejects incomplete framing", async ({
  page,
}) => {
  await page.goto("/match");
  const result = await page.evaluate(async () => {
    const { YgoProPacket } = await import(
      "/src/api/ocgcore/ocgAdapter/packet.ts"
    );
    const bytes = new Uint8Array(40006);
    new DataView(bytes.buffer).setUint16(0, 40001, true);
    bytes[2] = 23;
    bytes.set([1, 0, 22], 40003);
    let rejected = false;
    try {
      YgoProPacket.deserialize(bytes.slice(0, 30000).buffer);
    } catch {
      rejected = true;
    }
    return {
      sizes: YgoProPacket.deserialize(bytes.buffer).map((p) => [
        p.proto,
        p.exData.length,
      ]),
      rejected,
    };
  });
  expect(result).toEqual({
    sizes: [
      [23, 40000],
      [22, 0],
    ],
    rejected: true,
  });
});

test("exports and saves extracted decks from the replay picker", async ({
  page,
}, info) => {
  await returningDeckEditor({ page });
  await mockLobbyResources(page);
  const file = await writeReplayFixture(
    info,
    "export.yrp3d",
    combine([start(), embeddedDecks(true)]),
  );
  await page.goto("/match");
  await page.getByText("录像回放", { exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(file);
  await page.getByRole("button", { name: "提取卡组", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "提取录像卡组" });
  await expect(dialog.getByRole("heading")).toHaveText(["第 1 局"]);
  await expect(dialog).not.toContainText("服务器录像不包含副卡组");
  const alpha = dialog.getByRole("group", { name: "Alpha" });
  const beta = dialog.getByRole("group", { name: "Beta" });
  await expect(alpha.getByText("完整", { exact: true })).toBeVisible();
  const columns = await dialog
    .getByRole("group")
    .evaluateAll((rows) =>
      rows.map((row) =>
        Array.from(
          row.querySelectorAll("dd, button"),
          (cell) => cell.getBoundingClientRect().left,
        ),
      ),
    );
  expect(columns[0]).toEqual(columns[1]);
  const downloaded = page.waitForEvent("download");
  await alpha.getByRole("button", { name: "导出 YDK" }).click();
  const download = await downloaded;
  const path = info.outputPath("extracted.ydk");
  await download.saveAs(path);
  expect(await readYdkDeck(path, "Alpha")).toMatchObject({
    main: [46986414, 46986414, 89631139],
    extra: [23995346],
    side: [],
  });
  for (let index = 0; index < 2; index++) {
    await beta.getByRole("button", { name: "保存到本地卡组" }).click();
    await expect(
      page.getByText(`已保存：录像 1 - Beta${index ? " (2)" : ""}`, {
        exact: true,
      }),
    ).toBeVisible();
  }
  await page.goto("/build");
  await expect(
    page.getByRole("button", { name: "录像 1 - Beta (2)", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "录像 1 - Beta", exact: true })
    .click();
  const expected = {
    main: [15025844, 89631139, 15025844],
    extra: [23995346],
    side: [],
  };
  for (const zone of ["main", "extra", "side"] as const) {
    const cards = page
      .locator(`[data-deck-zone="${zone}"]`)
      .getByTestId("deck-card");
    await expect
      .poll(() =>
        cards.evaluateAll((nodes) =>
          nodes.map((node) => Number(node.getAttribute("data-card-code"))),
        ),
      )
      .toEqual(expected[zone]);
  }
});

test("groups replay decks by game and explains disabled actions during playback", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.setViewportSize({ width: 667, height: 320 });
  const players = [
    {
      name: "LongPlayerName123456",
      main: [46986414, 0, 89631139],
      extra: [23995346],
    },
    { name: "Empty", main: [], extra: [] },
  ];
  const file = await writeReplayFixture(
    info,
    "multiple.yrp3d",
    combine([
      sequence(),
      buildReplayRecord(231, serverReplayPayload(false, players)),
      sequence(),
      embeddedDecks(true),
    ]),
  );
  await uploadReplay(page, file);
  await pauseReplay(page);
  await page.getByTestId("replay-extract-decks").click();
  const dialog = page.getByRole("dialog", { name: "提取录像卡组" });
  await expect(dialog.getByRole("heading")).toHaveText(["第 1 局", "第 2 局"]);
  await expect(dialog).not.toContainText("服务器录像不包含副卡组");
  const decks = dialog.getByTestId("replay-extracted-deck");
  await expect(decks).toHaveCount(4);
  await expect(decks.first()).toContainText(players[0].name);
  await expect(decks.first().getByRole("definition")).toHaveText([
    "2 / 3",
    "1 / 1",
  ]);
  await expect(decks.first()).toContainText("不完整");
  await expect(decks.nth(1)).toContainText("空卡组");
  for (const deck of [decks.first(), decks.nth(1)]) {
    await expect(deck.getByRole("button", { name: "导出 YDK" })).toBeDisabled();
    await expect(
      deck.getByRole("button", { name: "保存到本地卡组" }),
    ).toBeDisabled();
  }
  await decks.last().scrollIntoViewIfNeeded();
  await expect(decks.last()).toBeInViewport({ ratio: 1 });
  await expect(
    decks.last().getByRole("button", { name: "导出 YDK" }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "关闭" }).click();
  const toggle = page.getByTestId("replay-toggle");
  const previous = await toggle.getAttribute("data-replay-index");
  await page.getByTestId("replay-advance").click();
  await expect(toggle).not.toHaveAttribute("data-replay-index", previous!);
});

test("can restart during animation and leave during a rebuild", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const file = await writeReplayFixture(info, "interrupt.yrp3d", sequence());
  await uploadReplay(page, file);
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "2",
  );
  await advanceReplayTo(page, ReplayAdvanceFlag.UPDATE_HP);
  await expect(page.getByTestId("duel-life-change")).toBeVisible();
  await page.getByTestId("replay-restart").click();
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-seeking",
    "false",
  );
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "0",
  );
  await expect(
    page.locator('[data-testid="duel-player-life"][data-player="me"]'),
  ).toHaveAttribute("data-life", "8000");
  for (let index = 0; index < 3; index++) {
    await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
    await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
      "data-replay-index",
      "2",
    );
    await page.getByTestId("replay-previous").click();
    await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
      "data-replay-index",
      "1",
    );
  }
  await page.evaluate(() => {
    document
      .querySelector<HTMLButtonElement>('[data-testid="replay-restart"]')!
      .click();
    document
      .querySelector<HTMLButtonElement>('[data-testid="duel-leave"]')!
      .click();
  });
  await expect(page).toHaveURL(/\/match/);
  await uploadReplay(page, file);
  await pauseReplay(page);
  await advanceReplayTo(page, ReplayAdvanceFlag.MOVE);
  await expect(page.getByTestId("replay-toggle")).toHaveAttribute(
    "data-replay-index",
    "2",
  );
  expect(errors).toEqual([]);
});

test("hand shuffle changes covered faces, restores the fan and survives seeking", async ({
  page,
}, info) => {
  const elf = 15025844;
  const magician = 46986414;
  const hand = (message: number, codes: number[]) => {
    const data = new Uint8Array(2 + 4 * codes.length);
    data.set([0, codes.length]);
    const view = new DataView(data.buffer);
    codes.forEach((code, i) => view.setUint32(2 + i * 4, code, true));
    return buildReplayRecord(message, data);
  };
  const file = await writeReplayFixture(
    info,
    "hand-shuffle.yrp3d",
    combine([
      start(),
      hand(90, [elf, magician, elf]),
      hand(33, [magician, elf, elf]),
      hand(33, [0, 0, 0]),
      buildReplayRecord(5, Uint8Array.of(0, 0)),
    ]),
  );
  await uploadReplay(page, file);
  await pauseReplay(page);
  const seek = (index: number) =>
    page.evaluate(async (index) => {
      const { replayStore } = await import("/src/stores/index.ts");
      return replayStore.seek(index);
    }, index);
  expect(await seek(1)).toBe(true);
  const order = async () =>
    (await snapshotDuelDom(page)).cards
      .filter((card) => card.zone === "HAND")
      .map((card) => card.code);
  expect(await order()).toEqual([elf, magician, elf]);
  const left = page.locator('[data-card-zone="HAND"][data-card-sequence="0"]');
  const before = await left.evaluate((el) => el.style.transform);
  const sampling = left.evaluate(async (el, initial) => {
    const surface = el.querySelector('[class*="img-wrap"]')!;
    const samples = [];
    do {
      samples.push({
        code: Number(el.getAttribute("data-card-code")),
        x: new DOMMatrix(getComputedStyle(el).transform).e,
        face: new DOMMatrix(getComputedStyle(surface).transform).m33,
      });
      await new Promise(requestAnimationFrame);
    } while (
      el.getAttribute("data-card-shuffling") === "true" ||
      el.getAttribute("data-card-code") === String(initial)
    );
    return samples;
  }, elf);
  await advanceReplayTo(page, ReplayAdvanceFlag.SHUFFLE_HAND_EXTRA);
  const frames = await sampling;
  const change = frames.findIndex((frame) => frame.code === magician);
  expect(change).toBeGreaterThan(0);
  expect(frames[change].face).toBeCloseTo(-1);
  expect(frames.some(({ x, face }) => x > 30 && face < 0)).toBe(true);
  expect(
    new Set(frames.slice(change).map(({ x }) => Math.round(x))).size,
  ).toBeGreaterThan(5);
  expect(await left.evaluate((el) => el.style.transform)).toEqual(before);
  expect(await order()).toEqual([magician, elf, elf]);
  await expectCardFace(left, true);

  await advanceReplayTo(page, ReplayAdvanceFlag.SHUFFLE_HAND_EXTRA);
  await expect(left).toHaveAttribute("data-card-shuffling", "true");
  expect(await seek(1)).toBe(true);
  expect(await order()).toEqual([elf, magician, elf]);
  expect(await seek(3)).toBe(true);
  expect(await order()).toEqual([0, 0, 0]);
  await expectCardFace(left, false);
});
