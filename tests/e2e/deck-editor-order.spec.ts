import {
  type CDPSession,
  expect,
  type Locator,
  type Page,
  test as base,
} from "@playwright/test";
import initSqlJs from "sql.js";

import { returningDeckEditor } from "./helpers/deckTour";

// 同名副本和多行主卡组共同覆盖按位置拖动，避免只按卡片密码操作。
const initialDeck = {
  deckName: "排序测试卡组",
  main: [
    1000001,
    1000002,
    1000001,
    ...Array.from({ length: 9 }, (_, i) => 1000003 + i),
  ],
  extra: [2000003, 2000001, 2000002],
  side: [1000012, 1000013, 1000014],
};
type Zone = "main" | "extra" | "side";
const test = base.extend<{ paginated: boolean }>({ paginated: false });
test.beforeEach(returningDeckEditor);
let database: Buffer;
let paginatedDatabase: Buffer;
let preReleaseDatabase: Buffer;

test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  preReleaseDatabase = Buffer.from(db.export());
  for (const [base, count, type] of [
    [1000001, 20, 1],
    [2000001, 3, 0x41],
  ]) {
    for (let i = 0; i < count; i++) {
      db.run("INSERT INTO datas (id, type) VALUES (?, ?)", [base + i, type]);
      db.run("INSERT INTO texts VALUES (?, ?, '')", [
        base + i,
        `排序测试卡 ${base + i}`,
      ]);
    }
  }
  db.run("UPDATE texts SET name = name || ? WHERE id = 1000004", [
    "超长卡片名称".repeat(12),
  ]);
  db.run("UPDATE texts SET desc = ? WHERE id = 1000001", [
    "用于阅读滚动的卡片效果。".repeat(70) + "效果末尾。",
  ]);
  db.run("INSERT INTO datas (id, type) VALUES (3000001, 2)");
  db.run("INSERT INTO texts VALUES (3000001, '短效果魔法', '抽1张卡。')");
  database = Buffer.from(db.export());
  for (let id = 4000001; id <= 4000270; id++) {
    db.run("INSERT INTO datas (id, type) VALUES (?, 1)", [id]);
    db.run("INSERT INTO texts VALUES (?, ?, ?)", [
      id,
      `分页测试 ${id}`,
      id === 4000239 ? "用于阅读滚动的卡片效果。".repeat(30) : "",
    ]);
  }
  paginatedDatabase = Buffer.from(db.export());
  db.close();
});

test.beforeEach(async ({ page, paginated }) => {
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release.cdb")
        ? preReleaseDatabase
        : paginated
        ? paginatedDatabase
        : database,
    }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({ body: "!system 1211 确认" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/mdpro3/deck/list?*", (route) =>
    route.fulfill({ json: { code: 0, data: { total: 0, records: [] } } }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (deck) => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
    const { deckStore } = await import("/src/stores/index.ts");
    await deckStore.reset();
    await deckStore.add(deck);
    const { deckDraftStore } = await import("/src/stores/deckDraftStore.ts");
    await deckDraftStore.open(
      deckStore.get(deck.deckName),
      `local:${deck.deckName}`,
    );
    history.pushState({}, "", "/build");
    dispatchEvent(new PopStateEvent("popstate"));
  }, initialDeck);
  await expect(page.getByTestId("deck-start-training")).toBeEnabled();
  await expectOrder(page, "main", initialDeck.main);
  await expect(page.getByTestId("route-veil")).toBeHidden();
});

const zone = (page: Page, type: Zone) =>
  page.locator(`[data-testid="deck-zone"][data-deck-zone="${type}"]`);
const cards = (page: Page, type: Zone) =>
  zone(page, type).getByTestId("deck-card");

/** 从界面 DOM 读取真实排列，而非只检查编辑器内部数组。 */
async function expectOrder(page: Page, type: Zone, expected: number[]) {
  await expect
    .poll(() =>
      cards(page, type).evaluateAll((nodes) =>
        nodes.map((node) => Number(node.getAttribute("data-card-code"))),
      ),
    )
    .toEqual(expected);
}

/** 分别拖到目标卡片左右半区，验证前后插入位置。 */
async function dragCard(
  page: Page,
  type: Zone,
  from: number,
  target: number,
  after = false,
) {
  const destination = cards(page, type).nth(target);
  const rect = await destination.boundingBox();
  expect(rect).not.toBeNull();
  await cards(page, type)
    .nth(from)
    .dragTo(destination, {
      targetPosition: { x: after ? rect!.width - 2 : 2, y: rect!.height / 2 },
    });
}

/** 同时检查修改标记和详情状态，防止拖动结束误触打开详情。 */
async function editorState(page: Page) {
  return page.evaluate(async () => {
    const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
    const { editingDeckToIDeck } = await import("/src/ui/BuildDeck/utils.ts");
    const { selectedCard } = await import("/src/ui/BuildDeck/index.tsx");
    return {
      deck: editingDeckToIDeck(editDeckStore),
      edited: editDeckStore.edited,
      detailOpen: selectedCard.open,
    };
  });
}

test("moves the chosen duplicate before and after cards, across rows and to the end", async ({
  page,
}) => {
  await dragCard(page, "main", 2, 0);
  const expected = [...initialDeck.main];
  expected.splice(0, 0, expected.splice(2, 1)[0]);
  await expectOrder(page, "main", expected);
  await dragCard(page, "main", 0, 3, true);
  expected.splice(3, 0, expected.shift()!);
  await expectOrder(page, "main", expected);
  await dragCard(page, "main", 11, 1);
  expected.splice(1, 0, expected.pop()!);
  await expectOrder(page, "main", expected);
  const rect = await zone(page, "main").boundingBox();
  await cards(page, "main")
    .first()
    .dragTo(zone(page, "main"), {
      targetPosition: { x: 24, y: rect!.height - 12 },
    });
  expected.push(expected.shift()!);
  await expectOrder(page, "main", expected);
  expect(await editorState(page)).toEqual({
    deck: { ...initialDeck, main: expected },
    edited: true,
    detailOpen: false,
  });
});

test("reorders a full main deck without applying card addition limits", async ({
  page,
}) => {
  const fullDeck = Array.from({ length: 20 }, (_, i) =>
    Array(3).fill(1000001 + i),
  ).flat();
  await page.evaluate(async (codes) => {
    const { fetchCard } = await import("/src/api/index.ts");
    const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
    editDeckStore.main = codes.map(fetchCard);
  }, fullDeck);
  await expectOrder(page, "main", fullDeck);
  await dragCard(page, "main", 5, 0);
  fullDeck.unshift(fullDeck.splice(5, 1)[0]);
  await expectOrder(page, "main", fullDeck);
  await dragCard(page, "main", 59, 0);
  fullDeck.unshift(fullDeck.pop()!);
  await expectOrder(page, "main", fullDeck);
  expect((await editorState(page)).deck.main).toHaveLength(60);
});

test("previews insertion without changing the deck when the drag is cancelled", async ({
  page,
}, info) => {
  const source = await cards(page, "main").nth(1).boundingBox();
  const target = await cards(page, "main").first().boundingBox();
  await page.mouse.move(
    source!.x + source!.width / 2,
    source!.y + source!.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    source!.x + source!.width / 2 + 10,
    source!.y + source!.height / 2,
    { steps: 3 },
  );
  await page.mouse.move(
    target!.x + target!.width / 4,
    target!.y + target!.height / 2,
    {
      steps: 10,
    },
  );
  // 等待拖拽后端处理这一帧，再在同一卡片上触发 dragover。
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  await page.mouse.move(
    target!.x + target!.width / 4 + 1,
    target!.y + target!.height / 2,
  );
  await expect(cards(page, "main").first()).toHaveAttribute(
    "data-drop-position",
    "before",
  );
  expect(await editorState(page)).toEqual({
    deck: initialDeck,
    edited: false,
    detailOpen: false,
  });
  await page.screenshot({ path: info.outputPath("deck-order-insertion.png") });
  const title = await page.getByPlaceholder("请输入卡组名字").boundingBox();
  await page.mouse.move(
    title!.x + title!.width / 2,
    title!.y + title!.height / 2,
    { steps: 10 },
  );
  await page.mouse.up();
  await expect(page.locator("[data-drop-position]")).toHaveCount(0);
  await dragCard(page, "main", 1, 1);
  expect(await editorState(page)).toEqual({
    deck: initialDeck,
    edited: false,
    detailOpen: false,
  });
});

test("preserves all three zones when saving and reopening the deck", async ({
  page,
}) => {
  await dragCard(page, "main", 3, 0);
  await dragCard(page, "extra", 2, 0);
  await dragCard(page, "side", 2, 0);
  const expected = (await editorState(page)).deck;
  expect(expected.extra).toEqual([2000002, 2000003, 2000001]);
  expect(expected.side).toEqual([1000014, 1000012, 1000013]);
  await page.getByRole("button", { name: "保存到本地", exact: true }).click();
  await expect.poll(async () => (await editorState(page)).edited).toBe(false);
  await page.reload();
  await expect(page.getByTestId("deck-start-training")).toBeVisible();
  await page
    .getByRole("button", { name: initialDeck.deckName, exact: true })
    .click();
  for (const type of ["main", "extra", "side"] as const)
    await expectOrder(page, type, expected[type]);
  expect((await editorState(page)).edited).toBe(false);
});

test("keeps the custom order when adding, moving and removing a specific duplicate", async ({
  page,
}) => {
  const expected = [...initialDeck.main];
  await dragCard(page, "main", 2, 0);
  expected.splice(0, 0, expected.splice(2, 1)[0]);
  const sideRect = await zone(page, "side").boundingBox();
  await cards(page, "main")
    .first()
    .dragTo(zone(page, "side"), {
      targetPosition: { x: 24, y: sideRect!.height - 12 },
    });
  expected.shift();
  await expectOrder(page, "main", expected);
  await expectOrder(page, "side", [...initialDeck.side, 1000001]);
  await cards(page, "side").last().click({ button: "middle" });
  expected.push(1000001);
  await expectOrder(page, "main", expected);
  await expectOrder(page, "side", initialDeck.side);
  await cards(page, "main").last().click({ button: "right" });
  expected.pop();
  await expectOrder(page, "main", expected);
  const searchCard = page.locator(
    '[data-testid="deck-card"][data-card-source="search"][data-card-code="1000005"]',
  );
  await searchCard.first().click({ button: "right" });
  expected.push(1000005);
  await expectOrder(page, "main", expected);
  await page.getByRole("button", { name: /排\s*序$/ }).click();
  await expectOrder(
    page,
    "main",
    [...expected].sort((a, b) => a - b),
  );
  await page
    .getByRole("button", { name: /重\s*置$/ })
    .first()
    .click();
  await expectOrder(page, "main", initialDeck.main);
});

test.describe("touch dragging", () => {
  test.use({ hasTouch: true });

  test("inserts a card using touch input", async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    const source = await cards(page, "main").nth(3).boundingBox();
    const target = await cards(page, "main").first().boundingBox();
    const start = {
      x: source!.x + source!.width / 2,
      y: source!.y + source!.height / 2,
    };
    const end = { x: target!.x + 2, y: target!.y + target!.height / 2 };
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start],
    });
    for (let i = 1; i <= 10; i++) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: start.x + ((end.x - start.x) * i) / 10,
            y: start.y + ((end.y - start.y) * i) / 10,
          },
        ],
      });
    }
    await expect(cards(page, "main").first()).toHaveAttribute(
      "data-drop-position",
      "before",
    );
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    const expected = [...initialDeck.main];
    expected.unshift(expected.splice(3, 1)[0]);
    await expectOrder(page, "main", expected);
    expect((await editorState(page)).detailOpen).toBe(false);
    await session.detach();
  });
});

test("an expanded rail and settings stay above open card details", async ({
  page,
}) => {
  await cards(page, "main").first().click();
  const detail = page.getByTestId("deck-card-detail");
  await expect(detail).toBeVisible();
  const rail = page.getByRole("navigation");
  await rail.hover({ position: { x: 8, y: 150 } });
  await expect(rail.getByText("组卡", { exact: true })).toHaveCSS(
    "opacity",
    "1",
  );
  await expect
    .poll(() =>
      rail.evaluate((nav) => {
        const railBox = nav.getBoundingClientRect();
        const detailBox = document
          .querySelector('[data-testid="deck-card-detail"]')!
          .getBoundingClientRect();
        const x = (railBox.right + detailBox.left) / 2;
        return (
          x > detailBox.left &&
          nav.contains(document.elementFromPoint(x, detailBox.top + 45))
        );
      }),
    )
    .toBe(true);
  await rail.getByRole("button", { name: "系统设置" }).click();
  const dialog = page.getByRole("dialog", { name: "系统设置" });
  await dialog.getByRole("checkbox", { name: "开启音乐" }).check();
  const music = dialog.getByRole("slider", { name: "音乐音量" });
  await music.press("Home");
  await music.press("ArrowRight");
  await expect(music).toHaveAttribute("aria-valuetext", "1%");
  await dialog.getByRole("tab", { name: "动画" }).click();
  await dialog.getByRole("checkbox", { name: "启用动画" }).uncheck();
  await expect(dialog.getByRole("slider", { name: "动画速度" })).toBeDisabled();
  await dialog.getByRole("tab", { name: "语言" }).click();
  await expect(dialog.getByRole("radio", { name: "简体中文" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(detail).toBeVisible();
});

async function swipeFrom(
  session: CDPSession,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (let i = 1; i <= 8; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }],
    });
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

test.describe("phone card details", () => {
  test.use({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  test("keeps the inspector on screen when rotating a scrolled card list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const result = page.locator('[data-card-source="search"]').first();
    await result.scrollIntoViewIfNeeded();
    await result.tap();
    const detail = page.getByTestId("deck-card-detail");
    await expect(detail).toBeInViewport({ ratio: 0.99 });
    for (const [width, height] of [
      [667, 375],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(detail).toBeInViewport({ ratio: 0.99 });
      await expect
        .poll(async () => {
          const add = await detail
            .getByRole("button", { name: "添加到主卡组" })
            .boundingBox();
          return Math.round(add?.height ?? 0);
        })
        .toBeGreaterThanOrEqual(44);
      if (width >= 768) {
        // The navigation rail transitions from the full-width portrait header.
        await expect
          .poll(async () => {
            const rail = (await page
              .getByRole("navigation")
              .first()
              .boundingBox())!;
            return (await detail.boundingBox())!.x - rail.x - rail.width;
          })
          .toBeGreaterThanOrEqual(0);
      }
    }
    await detail.getByRole("button", { name: "关闭卡片详情" }).tap();
    await expect(detail).toBeHidden();
  });

  test("landscape shows the spell effect beside the artwork without scrolling", async ({
    page,
  }) => {
    const input = page.getByTestId("deck-search-input");
    await input.fill("短效果魔法");
    await input.press("Enter");
    await input.blur();
    await page.locator('[data-card-source="search"]').first().tap();
    const detail = page.getByTestId("deck-card-detail");
    const text = detail.locator("section > div");
    await expect(text).toContainText("抽");
    for (const [width, height] of [
      [667, 375],
      [750, 280],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(text).toBeInViewport({ ratio: 0.99 });
      const art = (await detail.getByRole("link").boundingBox())!;
      const effect = (await text.boundingBox())!;
      expect(effect.x).toBeGreaterThanOrEqual(art.x + art.width);
      expect(effect.y).toBeLessThan(art.y + art.height);
      if (width < 768) {
        const nav = (await page.getByRole("navigation").first().boundingBox())!;
        expect((await detail.boundingBox())!.y).toBeGreaterThanOrEqual(
          nav.y + nav.height,
        );
      }
      const panel = (await detail.boundingBox())!;
      expect(panel.x + panel.width).toBeLessThan(width * 0.65);
      for (const button of await detail.locator("footer button").all()) {
        await expect(button).toBeInViewport({ ratio: 0.99 });
        const target = (await button.boundingBox())!;
        expect(Math.round(target.width)).toBeGreaterThanOrEqual(44);
        expect(Math.round(target.height)).toBeGreaterThanOrEqual(44);
      }
    }
    await detail.getByRole("button", { name: "添加到副卡组" }).tap();
    await expectOrder(page, "side", [...initialDeck.side, 3000001]);
  });

  test("keeps the results tappable next to the landscape inspector", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const detail = page.getByTestId("deck-card-detail");
    const result = (code: number) =>
      page.locator(`[data-card-source="search"][data-card-code="${code}"]`);
    const first = result(1000001);
    const second = result(1000002);
    await first.tap();
    const main = detail.getByRole("group", { name: "主卡组" });
    const side = detail.getByRole("group", { name: "副卡组" });
    await expect(main.locator("output")).toHaveText("2");
    const panel = (await detail.boundingBox())!;
    expect(panel.x + panel.width).toBeLessThan((await first.boundingBox())!.x);
    await side.getByRole("button", { name: "添加到副卡组" }).tap();
    await expect(side.locator("output")).toHaveText("1");

    await second.tap();
    await expect(detail).toHaveAttribute("data-card-code", "1000002");
    await expect(main.locator("output")).toHaveText("1");
    await expect(side.locator("output")).toHaveText("0");
    await first.tap();
    await expect(side.locator("output")).toHaveText("1");
    await side.getByRole("button", { name: "从副卡组移除" }).tap();
    await expectOrder(page, "side", initialDeck.side);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(detail).toBeInViewport({ ratio: 0.99 });
    const sheet = (await detail.boundingBox())!;
    expect(sheet.width).toBeGreaterThan(350);
    expect(sheet.y).toBeGreaterThan(400);
    await expect(main.locator("output")).toHaveText("2");
  });

  test("reading back to the start of a long landscape title does not dismiss the card", async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page
      .locator('[data-card-source="search"][data-card-code="1000004"]')
      .tap();
    const detail = page.getByTestId("deck-card-detail");
    const title = detail.getByTestId("deck-card-detail-name");
    await expect(title).toContainText("超长卡片名称");
    const session = await context.newCDPSession(page);
    const bounds = (await title.boundingBox())!;
    const scrollTop = () => title.evaluate((el) => el.scrollTop);
    const swipe = (dy: number) =>
      swipeFrom(session, bounds.x + 80, bounds.y + bounds.height - 4, 0, dy);
    await swipe(-34);
    await expect.poll(scrollTop).toBeGreaterThan(0);
    await swipe(120);
    await expect.poll(scrollTop).toBe(0);
    await expect(detail.locator("[data-exit]")).toHaveCount(0);
    await expect(title).toBeVisible();
    await swipe(95);
    await expect(detail).toBeHidden();
    await session.detach();
  });

  test("a touchscreen with a fine primary pointer still offers quantity controls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.addInitScript(() => {
      // Chrome's touch emulation normally reports a coarse primary pointer.
      const match = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        match(
          query
            .replace("(pointer: coarse)", "(pointer: none)")
            .replace("(pointer: fine)", "(pointer: coarse)"),
        );
    });
    await page.reload();
    await page.locator('[data-card-source="search"]').first().tap();
    const detail = page.getByTestId("deck-card-detail");
    await detail.getByRole("button", { name: "添加到副卡组" }).tap();
    await expect(
      detail.getByRole("group", { name: "副卡组" }).locator("output"),
    ).toHaveText("1");
  });

  test("disabling motion during or before a swipe never leaves the inspector stuck", async ({
    page,
    context,
  }) => {
    const session = await context.newCDPSession(page);
    const result = page.locator('[data-card-source="search"]').first();
    const detail = page.getByTestId("deck-card-detail");
    const pause = await page.addStyleTag({
      content: "[data-exit] { animation-play-state: paused !important; }",
    });
    for (const [index, [dx, dy]] of [
      [-100, 0],
      [0, 85],
      [-100, 0],
    ].entries()) {
      await result.tap();
      const header = detail.locator("header");
      await expect(header).toBeVisible();
      const box = (await header.boundingBox())!;
      await swipeFrom(session, box.x + box.width / 2, box.y + 18, dx, dy);
      if (index === 0) {
        await expect(detail.locator("[data-exit]")).toBeVisible();
        await page.evaluate(async () => {
          const { settingStore } = await import(
            "/src/stores/settingStore/index.ts"
          );
          settingStore.saveAnimationConfig({ enabled: false });
        });
      }
      await expect(detail).toBeHidden();
      if (index === 0) await pause.evaluate((node) => node.remove());
    }
    await session.detach();
  });

  test("reads a long card and dismisses it back to the same list position", async ({
    page,
    context,
  }) => {
    const input = page.getByTestId("deck-search-input");
    await input.fill("排序测试卡");
    await input.press("Enter");
    await input.blur();
    const result = page.locator(
      '[data-card-source="search"][data-card-code="1000001"]',
    );
    await result.scrollIntoViewIfNeeded();
    const position = () =>
      result.evaluate((el) => el.getBoundingClientRect().top);
    const before = await position();
    await result.tap();
    const detail = page.getByTestId("deck-card-detail");
    const effect = detail.locator("section");
    await expect(detail.getByTestId("deck-card-detail-name")).toHaveText(
      "排序测试卡 1000001",
    );
    await expect(effect.getByText(/用于阅读滚动/)).toBeVisible();
    await expect(detail).toHaveCSS("transform", "none");
    await expect(detail).toBeInViewport({ ratio: 0.99 });
    const box = (await detail.boundingBox())!;
    expect(box.height).toBeLessThan(320);
    expect((await effect.boundingBox())!.y + 40).toBeLessThan(
      box.y + box.height,
    );

    const session = await context.newCDPSession(page);
    const swipe = async (dx: number, dy: number) => {
      const x = box.x + box.width * 0.78;
      const y = box.y + box.height * 0.67;
      await swipeFrom(session, x, y, dx, dy);
    };
    const effectTop = () =>
      effect.evaluate((el) => el.getBoundingClientRect().top);
    const initialTop = await effectTop();
    await swipe(0, -135);
    await expect.poll(effectTop).toBeLessThan(initialTop - 30);
    // The second contact starts and ends outside the panel before the first finger moves.
    await effect.evaluate((body) => {
      const outside = document.querySelector(
        '[data-testid="deck-search-input"]',
      )!;
      const touch = (identifier: number, target: Element, clientX: number) =>
        new Touch({
          identifier,
          target,
          clientX,
          clientY: target.getBoundingClientRect().top + 8,
        });
      const first = touch(1, body, 220);
      const second = touch(2, outside, 100);
      const end = touch(1, body, 70);
      const dispatch = (type: string, changed: Touch, touches: Touch[]) =>
        changed.target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches,
            changedTouches: [changed],
          }),
        );
      dispatch("touchstart", first, [first]);
      dispatch("touchstart", second, [first, second]);
      dispatch("touchend", second, [first]);
      dispatch("touchmove", end, [end]);
      dispatch("touchend", end, []);
    });
    await expect(
      detail.getByRole("button", { name: "关闭卡片详情" }),
    ).toBeVisible();
    await swipe(-145, 2);
    await expect(detail).toBeHidden();
    expect(await position()).toBeCloseTo(before);
    await expect(input).toHaveValue("排序测试卡");

    await input.fill("短效果魔法");
    await input.press("Enter");
    await page
      .locator('[data-card-code="3000001"][data-card-source="search"]')
      .tap();
    await expect(effect).toContainText("抽");
    expect((await detail.boundingBox())!.height).toBeLessThan(box.height);
    await expect(detail.locator("dt")).toHaveCount(1);
    await detail.getByRole("button", { name: "关闭卡片详情" }).tap();
    await expect(detail).toBeHidden();
    await session.detach();
  });
});

test.describe("portrait deck search", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test.describe("multiple pages", () => {
    test.use({ paginated: true });
    test("pans over cards, pages both ways and dismisses back to the same result", async ({
      page,
      context,
    }) => {
      const input = page.getByTestId("deck-search-input");
      await input.fill("分页测试");
      await input.press("Enter");
      await input.blur();
      const results = page.locator('[data-card-source="search"]');
      const detail = page.getByTestId("deck-card-detail");
      const current = page.locator('.neos-pagination [aria-current="page"]');
      const session = await context.newCDPSession(page);
      const swipe = async (target: Locator, dx: number, dy: number) => {
        const rect = (await target.boundingBox())!;
        await swipeFrom(
          session,
          rect.x + rect.width * 0.65,
          rect.y + rect.height * 0.4,
          dx,
          dy,
        );
      };
      const top = (el: Locator) =>
        el.evaluate((node) => node.getBoundingClientRect().top);
      await expect(results.first()).toHaveAttribute(
        "data-card-code",
        "4000001",
      );
      await results
        .nth(12)
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      const before = await top(results.first());
      await swipe(results.nth(12), 0, -175);
      await expect.poll(() => top(results.first())).toBeLessThan(before - 50);
      await expect(detail).toBeHidden();
      for (const [name, number, first] of [
        ["下一页", 2, 4000197],
        ["上一页", 1, 4000001],
        ["下一页", 2, 4000197],
      ] as const) {
        const button = page.getByRole("button", { name, exact: true });
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport();
        await button.tap();
        await expect(current).toHaveText(String(number));
        await expect(results.first()).toHaveAttribute(
          "data-card-code",
          String(first),
        );
        await expect(results.first()).toBeInViewport();
      }
      const result = results.nth(42);
      await result.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const position = await top(result);
      const effect = detail.locator("section");
      for (const direction of ["down", "left"]) {
        await result.tap();
        await expect(detail.getByTestId("deck-card-detail-name")).toHaveText(
          "分页测试 4000239",
        );
        const body = effect.locator("..");
        if (direction === "down") {
          await swipe(body, 0, -160);
          await expect
            .poll(() => body.evaluate((el) => el.scrollTop))
            .toBeGreaterThan(25);
          await swipe(body, 0, 160);
          await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBe(0);
          await expect(detail).toBeVisible();
        }
        // Freeze one intermediate frame to verify the direction before unmount.
        await detail.evaluate((root) => {
          root.addEventListener(
            "animationstart",
            (event) => {
              const animation = (
                event.target as HTMLElement
              ).getAnimations()[0];
              animation.pause();
              animation.currentTime =
                Number(animation.effect!.getTiming().duration) / 2;
            },
            { once: true },
          );
        });
        const start = (await body.boundingBox())!;
        await swipe(
          body,
          direction === "left" ? -145 : 0,
          direction === "down" ? 110 : 0,
        );
        await expect
          .poll(async () => {
            const box = await body.boundingBox();
            return (
              box && [Math.sign(box.x - start.x), Math.sign(box.y - start.y)]
            );
          })
          .toEqual(direction === "down" ? [0, 1] : [-1, 0]);
        await detail.evaluate((root) =>
          root
            .getAnimations({ subtree: true })
            .forEach((animation) => animation.play()),
        );
        await expect(detail).toBeHidden();
        await expect(input).toHaveValue("分页测试");
        await expect(current).toHaveText("2");
        expect(await top(result)).toBeCloseTo(position);
      }
      for (const zone of ["main", "extra", "side"] as const) {
        await expectOrder(page, zone, initialDeck[zone]);
      }
      await session.detach();
    });
  });

  test("edits both quantities in place without reordering duplicates or exceeding the copy limit", async ({
    page,
  }) => {
    const detail = page.getByTestId("deck-card-detail");
    const main = detail.getByRole("group", { name: "主卡组" });
    const side = detail.getByRole("group", { name: "副卡组" });
    const close = detail.getByRole("button", { name: "关闭卡片详情" });
    const check = async (mainCount: number, sideCount: number) => {
      await expect(main.locator("output")).toHaveText(String(mainCount));
      await expect(side.locator("output")).toHaveText(String(sideCount));
    };
    await page
      .locator('[data-card-source="search"][data-card-code="1000001"]')
      .tap();
    await check(2, 0);
    await expect(
      side.getByRole("button", { name: "从副卡组移除" }),
    ).toBeDisabled();
    await main.getByRole("button", { name: "添加到主卡组" }).tap();
    await check(3, 0);
    await expectOrder(page, "main", [...initialDeck.main, 1000001]);
    await expectOrder(page, "side", initialDeck.side);
    await expectOrder(page, "extra", initialDeck.extra);
    await side.getByRole("button", { name: "添加到副卡组" }).tap();
    await expect(page.getByText("超过同名卡 3 张的上限")).toBeVisible();
    await check(3, 0);
    await main.getByRole("button", { name: "从主卡组移除" }).tap();
    await check(2, 0);
    await expectOrder(page, "main", initialDeck.main);
    await close.tap();

    await page
      .locator('[data-card-source="search"][data-card-code="1000002"]')
      .tap();
    await check(1, 0);
    await side.getByRole("button", { name: "添加到副卡组" }).tap();
    await check(1, 1);
    await expectOrder(page, "main", initialDeck.main);
    await expectOrder(page, "side", [...initialDeck.side, 1000002]);
    await expectOrder(page, "extra", initialDeck.extra);
    await close.tap();
    await cards(page, "side").last().tap();
    await check(1, 1);
    await side.getByRole("button", { name: "从副卡组移除" }).tap();
    await check(1, 0);
    await expectOrder(page, "side", initialDeck.side);
  });

  test("routes Extra Deck monsters and enforces Side Deck capacity independently", async ({
    page,
  }) => {
    const fullSide = Array.from({ length: 15 }, (_, i) => 1000003 + i);
    await page.evaluate(async (codes) => {
      const { fetchCard } = await import("/src/api/index.ts");
      const { editDeckStore } = await import("/src/ui/BuildDeck/store.ts");
      editDeckStore.side = codes.map(fetchCard);
    }, fullSide);
    const detail = page.getByTestId("deck-card-detail");
    await page
      .locator('[data-card-source="search"][data-card-code="2000001"]')
      .tap();
    await detail.getByRole("button", { name: "添加到副卡组" }).tap();
    await expect(page.getByText("超过 15 张的上限")).toBeVisible();
    await expectOrder(page, "side", fullSide);
    await detail.getByRole("button", { name: "添加到额外卡组" }).tap();
    await expectOrder(page, "extra", [...initialDeck.extra, 2000001]);
    await expectOrder(page, "main", initialDeck.main);
    await detail.getByRole("button", { name: "从额外卡组移除" }).tap();
    await expectOrder(page, "extra", initialDeck.extra);
    await expectOrder(page, "side", fullSide);
  });

  test("keeps the player's scale when searching before and after a pinch", async ({
    page,
    context,
  }, info) => {
    const input = page.getByTestId("deck-search-input");
    await input.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(input).toHaveCSS("font-size", "16px");
    const scale = () => page.evaluate(() => visualViewport!.scale);
    const initial = await scale();
    const card = cards(page, "main").first();
    const cardWidth = () =>
      card.evaluate((el) => el.getBoundingClientRect().width);
    const width = await cardWidth();

    // Touch coordinates are relative to the visible viewport after a pinch.
    const center = (target: Locator) =>
      target.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return {
          x: Math.round(
            rect.left + rect.width / 2 - visualViewport!.offsetLeft,
          ),
          y: Math.round(rect.top + rect.height / 2 - visualViewport!.offsetTop),
        };
      });

    const searchAtScale = async (
      query: string,
      count: number,
      expected: number,
    ) => {
      const point = await center(input);
      await page.touchscreen.tap(point.x, point.y);
      await expect(input).toBeFocused();
      expect(await scale()).toBeCloseTo(expected);
      await input.fill(query);
      await input.press("Enter");
      await expect(page.locator('[data-card-source="search"]')).toHaveCount(
        count,
      );
      expect(await scale()).toBeCloseTo(expected);
      await input.blur();
      expect(await scale()).toBeCloseTo(expected);
      expect(await cardWidth()).toBeCloseTo(width);
    };

    await searchAtScale("排序测试卡 100000", 9, initial);
    await page.screenshot({ path: info.outputPath("search-initial.png") });

    // Send native touchscreen pinches through Chrome's input pipeline.
    const session = await context.newCDPSession(page);
    await session.send("Input.synthesizePinchGesture", {
      ...(await center(input)),
      scaleFactor: 1.8,
      gestureSourceType: "touch",
    });
    await expect.poll(scale).toBeGreaterThan(initial * 1.5);
    const zoomed = await scale();
    await searchAtScale("排序测试卡", 23, zoomed);
    await page.screenshot({ path: info.outputPath("search-zoomed.png") });
    // Start on distinct draggable cards so each target receives one touch.
    const results = page.locator('[data-card-source="search"]');
    await results
      .nth(11)
      .evaluate((el) =>
        el.scrollIntoView({ block: "center", inline: "center" }),
      );
    const first = await center(results.nth(2));
    const second = await center(results.nth(20));
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [first, second],
    });
    for (let step = 1; step <= 8; step++) {
      const dx = ((second.x - first.x) * step) / 18;
      const dy = ((second.y - first.y) * step) / 18;
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          { x: first.x + dx, y: first.y + dy },
          { x: second.x - dx, y: second.y - dy },
        ],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect.poll(scale).toBeCloseTo(initial);
    expect(await cardWidth()).toBeCloseTo(width);
    await page.screenshot({ path: info.outputPath("search-restored.png") });
    for (const zone of ["main", "extra", "side"] as const) {
      await expectOrder(page, zone, initialDeck[zone]);
    }
    await session.detach();
  });
});
