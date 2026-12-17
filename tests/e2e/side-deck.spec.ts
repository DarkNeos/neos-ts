import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { readYdkDeck } from "./helpers/live";

type Zone = "main" | "extra" | "side";
const initialDeck = {
  deckName: "换 side 测试卡组",
  main: [1000001, 1000006, 1000001, 1000007, 1000008, 1000009],
  extra: [1000002, 1000003, 1000004, 1000005, 1000002, 1000010],
  side: Array.from({ length: 10 }, (_, i) => 1000001 + i),
};
let database: Buffer;
let sky: typeof initialDeck;

test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  // 普通、融合、同调、超量、连接、普通灵摆、仪式、魔法、陷阱、融合灵摆。
  for (const [i, type] of [
    1, 0x41, 0x2001, 0x800001, 0x4000001, 0x1000001, 0x81, 2, 4, 0x1000041,
  ].entries()) {
    db.run("INSERT INTO datas (id, type) VALUES (?, ?)", [1000001 + i, type]);
    db.run("INSERT INTO texts VALUES (?, ?, '')", [
      1000001 + i,
      `换 side 测试卡 ${i}`,
    ]);
  }
  sky = await readYdkDeck(
    "neos-assets/structure-decks/Sky Striker Ace.ydk",
    "Sky Striker Ace",
  );
  const names = new Map([
    [10045474, "无限泡影"],
    [34267821, "古遗物-圣枪"],
    [27204311, "原始生命态 尼比鲁"],
    [23002292, "红色重启"],
  ]);
  for (const code of new Set([...sky.main, ...sky.extra, ...sky.side])) {
    // Only the Main/Extra distinction matters to the fixture's move rules.
    const type = sky.extra.includes(code) ? 0x4000001 : 1;
    db.run("INSERT INTO datas (id, type) VALUES (?, ?)", [code, type]);
    db.run("INSERT INTO texts VALUES (?, ?, '')", [
      code,
      names.get(code) ?? String(code),
    ]);
  }
  database = Buffer.from(db.export());
  db.close();
});

test.beforeEach(async ({ page, hasTouch }) => {
  const deck = hasTouch ? sky : initialDeck;
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({ body: "!system 1211 确认" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (deck) => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { sideStore, SideStage } = await import("/src/stores/index.ts");
    window.__sent = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__sent.push([...data]),
      },
    });
    sideStore.setSideDeck(deck);
    sideStore.stage = SideStage.SIDE_CHANGING;
    history.pushState({}, "", "/side");
    dispatchEvent(new PopStateEvent("popstate"));
  }, deck);
  await expect(
    page.getByText(hasTouch ? /滑动浏览/ : "拖动或右键卡片更换副卡组"),
  ).toBeVisible();
  await expectDeck(page, deck);
});

const zone = (page: Page, type: Zone) =>
  page.locator(`[data-testid="deck-zone"][data-deck-zone="${type}"]`);
const cards = (page: Page, type: Zone) =>
  zone(page, type).getByTestId("deck-card");

async function expectDeck(page: Page, expected: typeof initialDeck) {
  for (const type of ["main", "extra", "side"] as const) {
    await expect
      .poll(() =>
        cards(page, type).evaluateAll((nodes) =>
          nodes.map((node) => Number(node.getAttribute("data-card-code"))),
        ),
      )
      .toEqual(expected[type]);
  }
}

test("right click moves the chosen main and extra duplicates to side and reset restores them", async ({
  page,
}) => {
  await cards(page, "main").nth(2).click();
  await expectDeck(page, initialDeck);

  await cards(page, "main").nth(2).click({ button: "right" });
  const expected = structuredClone(initialDeck);
  expected.side.push(expected.main.splice(2, 1)[0]);
  await expectDeck(page, expected);

  await cards(page, "extra").nth(4).click({ button: "right" });
  expected.side.push(expected.extra.splice(4, 1)[0]);
  await expectDeck(page, expected);
  await page.getByRole("button", { name: /重\s*置/ }).click();
  await expectDeck(page, initialDeck);
});

test("right click returns side cards to main or extra according to their card types", async ({
  page,
}) => {
  const expected = structuredClone(initialDeck);
  const destinations: Zone[] = [
    "main",
    "extra",
    "extra",
    "extra",
    "extra",
    "main",
    "main",
    "main",
    "main",
    "extra",
  ];
  for (const destination of destinations) {
    await cards(page, "side").first().click({ button: "right" });
    expected[destination].push(expected.side.shift()!);
    await expectDeck(page, expected);
  }
});

test("dragging and right click can be mixed and confirmation submits the resulting deck", async ({
  page,
}) => {
  await cards(page, "main").nth(2).dragTo(cards(page, "extra").first());
  await expect(page.getByText("卡片种类不符合")).toBeVisible();
  await expectDeck(page, initialDeck);

  await cards(page, "main").nth(2).dragTo(cards(page, "side").first());
  const expected = structuredClone(initialDeck);
  expected.side.push(expected.main.splice(2, 1)[0]);
  await expectDeck(page, expected);
  await cards(page, "side").nth(5).click({ button: "right" });
  expected.main.push(expected.side.splice(5, 1)[0]);
  await expectDeck(page, expected);

  await page.getByRole("button", { name: /确\s*定/ }).click();
  await expectSubmission(page, expected);
});

async function expectSubmission(page: Page, expected: typeof initialDeck) {
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem("side_deck")!)),
  ).toEqual(expected);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent).toHaveLength(1);
  const payload = Uint8Array.from(sent[0]);
  expect(payload[2]).toBe(0x02); // CTOS_UPDATE_DECK
  const view = new DataView(payload.buffer);
  const values = Array.from({ length: (payload.length - 3) / 4 }, (_, i) =>
    view.getUint32(3 + i * 4, true),
  );
  expect(values).toEqual([
    expected.main.length + expected.extra.length,
    expected.side.length,
    ...expected.main,
    ...expected.extra,
    ...expected.side,
  ]);
}

test("side decking keeps details beside the cards at a narrow viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 680, height: 720 });
  const detail = page.getByTestId("deck-card-detail");
  await expect(detail).toHaveCSS("position", "absolute");
  const first = cards(page, "main").first();
  await first.click();
  await expect(page.getByTestId("deck-card-detail-name")).toContainText(
    "测试卡",
  );
  const cardBox = (await first.boundingBox())!;
  const detailBox = (await detail.boundingBox())!;
  expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(detailBox.x);
  await expect(detail.getByRole("button")).toHaveCount(0);
});

test("phone side deck keeps every zone and the next-game turn choice reachable", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const type of ["main", "extra", "side"] as const) {
    const first = cards(page, type).first();
    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport({ ratio: 1 });
    await first.click();
    await expect(page.getByTestId("deck-card-detail-name")).toContainText(
      "测试卡",
    );
  }
  await page.getByRole("button", { name: /确\s*定/ }).click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  await page.screenshot({ path: info.outputPath("side-phone.png") });
  await page.evaluate(async () => {
    const { sideStore, SideStage } = await import("/src/stores/index.ts");
    sideStore.stage = SideStage.TP_SELECTING;
  });
  const dialog = page.getByRole("dialog", { name: "选择先后手" });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.getByRole("button", { name: /后\s*手/ }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
});

test.describe("portrait touch side decking", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test("swipes browse without moving cards and named transfers work across screens", async ({
    page,
  }) => {
    const touch = await page.context().newCDPSession(page);
    const first = cards(page, "main").first();
    const last = cards(page, "side").last();
    const detail = page.getByTestId("deck-card-detail-name");
    const counts = page.getByRole("status").filter({ hasText: "主卡组" });
    const move = (zone: string) =>
      page.getByRole("button", { name: "移至" + zone });
    async function swipe(fromY: number, toY: number) {
      const x = 44;
      expect(
        await page.evaluate(
          ({ x, y }) =>
            !!document
              .elementFromPoint(x, y)
              ?.closest('[data-testid="deck-card"]'),
          { x, y: fromY },
        ),
      ).toBe(true);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y: fromY }],
      });
      for (let i = 1; i <= 12; i++) {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: fromY + ((toY - fromY) * i) / 12 }],
        });
      }
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
    }

    await expect(first).toBeInViewport({ ratio: 1 });
    await expect(last).not.toBeInViewport();
    await swipe(716, 65);
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(cards(page, "extra").first()).toBeInViewport();
    await expect(detail).toHaveCount(0);
    await last.tap();
    await expect(detail).toHaveText("红色重启");
    await expect(move("主卡组")).toBeInViewport({ ratio: 1 });
    await expect(move("额外卡组")).toHaveCount(0);
    await page.getByRole("button", { name: "关闭卡片详情" }).tap();
    await swipe(185, 835);
    await expect(first).toBeInViewport({ ratio: 1 });
    await expectDeck(page, sky);

    const draft = structuredClone(sky);
    await first.tap();
    await expect(first).toHaveAttribute("data-selected", "true");
    await expect(detail).toHaveText("原始生命态 尼比鲁");
    const action = (await move("副卡组").boundingBox())!;
    expect(action.height).toBeLessThanOrEqual(30);
    // The space above the compact label still belongs to the touch target.
    await page.touchscreen.tap(action.x + action.width / 2, action.y - 5);
    draft.side.push(draft.main.shift()!);
    await expectDeck(page, draft);
    await expect(counts).toHaveText(/主卡组 43.*额外卡组 15.*副卡组 16/);
    await swipe(716, 65);
    const redReboot = cards(page, "side").nth(14);
    await expect(redReboot).toBeInViewport({ ratio: 1 });
    await redReboot.tap();
    await expect(detail).toHaveText("红色重启");
    await move("主卡组").tap();
    draft.main.push(draft.side.splice(14, 1)[0]);
    await expectDeck(page, draft);
    await page.getByRole("button", { name: /重\s*置/ }).tap();
    await expectDeck(page, sky);
    await expect(detail).toHaveCount(0);

    const expected = structuredClone(sky);
    const trap = cards(page, "main").last();
    await expect(trap).toBeInViewport({ ratio: 1 });
    await trap.tap();
    await expect(detail).toHaveText("无限泡影");
    await move("副卡组").tap();
    expected.side.push(expected.main.pop()!);
    await expectDeck(page, expected);
    const lancea = cards(page, "side").nth(2);
    await expect(lancea).toBeInViewport({ ratio: 1 });
    await lancea.tap();
    await expect(detail).toHaveText("古遗物-圣枪");
    await expect(move("额外卡组")).toHaveCount(0);
    await move("主卡组").tap();
    expected.main.push(expected.side.splice(2, 1)[0]);
    await expectDeck(page, expected);
    await expect(counts).toHaveText(/主卡组 44.*额外卡组 15.*副卡组 15/);
    expect(await page.evaluate(() => window.__sent)).toHaveLength(0);
    await page.getByRole("button", { name: /确\s*定/ }).tap();
    await expectSubmission(page, expected);
  });
});
