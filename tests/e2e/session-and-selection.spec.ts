import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";
import {
  YGOProCtosChat,
  YGOProMsgNewPhase,
  YGOProMsgNewTurn,
  YGOProMsgReloadField,
  YGOProMsgResetTime,
  YGOProMsgStart,
  YGOProStocChat,
  YGOProStocGameMsg,
  YGOProStocHsPlayerEnter,
  YGOProStocTimeLimit,
  YGOProStocTypeChange,
} from "ygopro-msg-encode";

import type { Decision } from "../../src/service/duel/agent/session";
import { buildAttachedRequest } from "../../agent/src/duel/attachedRequest";
import { prepareMainPhase } from "./helpers/duel-agent";
import { expectCardFace } from "./helpers/card-geometry";
import { serverReplayPayload } from "./helpers/serverReplay";

let database: Buffer;
test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  db.run(
    "INSERT INTO datas (id, type) VALUES (1000001, 1); INSERT INTO texts VALUES (1000001, '圣月之魔导士 恩底弥翁', '');",
  );
  database = Buffer.from(db.export());
  db.close();
});

async function resources(page: Page) {
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({
      body: "!system 1211 确认\n!system 1295 取消\n!system 1000 卡组\n!system 1001 手牌\n!system 1002 怪兽区\n!system 1003 魔陷区\n!system 1004 墓地\n!system 1153 盖放",
    }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
}
async function setup(page: Page, source = "custom") {
  await resources(page);
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async (source) => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { matStore } = await import("/src/stores/index.ts");
    window.__sent = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__sent.push([...data]),
      },
    }, source);
    matStore.selfType = 1;
    matStore.currentPlayer = 0;
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  }, source);
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await page.waitForTimeout(1100);
}

for (const mode of [
  "athletic", "entertain", "custom", "watch", "replay", "training", "ai",
]) {
  test("opponent cannot attach to " + mode, async ({ page }) => {
    await setup(page, mode);
    const result = await page.evaluate(async () => {
      const api = window.neosAgent.opponent;
      return [
        api.pending(),
        api.create("fake"),
        api.observe("fake"),
        await api.waitForAction("fake"),
        api.ready("fake", "fake"),
        api.act("fake", {}),
        window.__sent.length,
      ];
    });
    expect(result).toEqual([null, null, null, null, "rejected", "rejected", 0]);
  });
}

test("duel chat keeps the field centered and shrinks after sending wrapped text", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "聊天室", exact: true }).click();
  const field = page.locator(".duel-chat textarea");
  const row = field.locator("..");
  const send = row.getByRole("button");
  await field.fill("he");
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("padding-left", "8px");
  const height = () => field.evaluate((el) => el.clientHeight);
  const single = await height();
  const center = async (target: typeof field) =>
    target.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
  await expect
    .poll(async () => Math.abs((await center(field)) - (await center(row))))
    .toBeLessThan(1);
  await expect
    .poll(async () =>
      Math.abs((await center(field)) - (await center(send.locator("svg")))),
    )
    .toBeLessThan(2);
  const message = "he" + " hello".repeat(23);
  await field.fill(message);
  await expect.poll(height).toBeGreaterThan(single);
  expect(
    await field.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true);
  expect(
    await field.evaluate(
      (el) =>
        el.getBoundingClientRect().right <=
        el.parentElement!.querySelector("button")!.getBoundingClientRect().left,
    ),
  ).toBe(true);
  await send.click();
  await expect(field).toHaveValue("");
  await expect.poll(height).toBe(single);
  const sent = await page.evaluate(() => window.__sent.at(-1));
  expect(sent).toEqual([
    ...new YGOProCtosChat().fromPartial({ msg: message }).toFullPayload(),
  ]);
});

async function openSelection(page: Page, max = 1) {
  await page.evaluate(async (max) => {
    const { displaySimpleSelectCardsModal } = await import(
      "/src/ui/Duel/Message/SimpleSelectCardsModal/index.tsx"
    );
    const { ygopro } = await import("/src/api/index.ts");
    window.__selected = null;
    const cards = [89631139, 46986414, 15025844].map((code, index) => ({
      meta: { id: code, data: {}, text: { name: `Card ${index}` } },
      location: new ygopro.CardLocation({
        controller: 0,
        zone: index === 2 ? ygopro.CardZone.GRAVE : ygopro.CardZone.HAND,
        sequence: index,
      }),
      response: index,
    }));
    if (max > 1) {
      const { displaySelectActionsModal } = await import(
        "/src/ui/Duel/Message/SelectActionsModal/index.tsx"
      );
      void displaySelectActionsModal({ min: 2, max, selectables: cards });
      return;
    }
    void displaySimpleSelectCardsModal({ selectables: cards }).then(
      (result) => {
        window.__selected = result.map((c) => c.response);
      },
    );
  }, max);
}

test("keyboard selection keeps focus while inspecting cards and submits once", async ({
  page,
}) => {
  await setup(page);
  await openSelection(page);
  const options = page.getByTestId("duel-select-card-option");
  const progress = page.getByTestId("duel-select-card-progress");
  await expect(progress).toHaveText("0 / 1");
  await options.first().click({ trial: true });
  await options.first().focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("duel-card-detail")).toBeVisible();
  await expect(options.first()).toBeFocused();
  await expect(options.first()).toHaveAttribute("aria-pressed", "true");
  await expect(options.first()).toHaveAccessibleName("Card 0，候选 1");
  await expect(progress).toHaveText("1 / 1");
  await expect.poll(() => page.evaluate(() => window.__selected)).toBeNull();

  await page.keyboard.press("Tab");
  await expect(options.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(options.first()).toHaveAttribute("aria-pressed", "false");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "false");
  await expect(progress).toHaveText("0 / 1");

  // 跨区域时先经过可用方向键滚动的容器，再进入该区域的卡片。
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(options.nth(2)).toBeFocused();
  await page.keyboard.press("Space");
  await page.getByTestId("duel-select-card-submit").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.__selected)).toEqual([2]);
  await expect(page.getByTestId("duel-select-cards-modal")).toBeHidden();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

test("multiple card selection exposes its count and non-color selected markers", async ({
  page,
}) => {
  await setup(page);
  await openSelection(page, 2);
  const options = page.getByTestId("duel-select-card-option");
  const submit = page.getByTestId("duel-select-card-submit");
  const progress = page.getByTestId("duel-select-card-progress");
  await options.first().click({ trial: true });
  await options.first().focus();
  await page.keyboard.press("Space");
  await expect(progress).toHaveText("1 / 2");
  await expect(submit).toBeDisabled();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await expect(progress).toHaveText("2 / 2");
  await expect(options.getByTestId("duel-select-card-mark")).toHaveCount(2);
  await expect(submit).toBeEnabled();
  await submit.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  expect(await page.evaluate(() => window.__sent[0].slice(-3))).toEqual([
    2, 0, 1,
  ]);
});

test("single selection replaces the previous card within and across zones", async ({
  page,
}) => {
  await setup(page);
  await openSelection(page);
  const options = page.getByTestId("duel-select-card-option");
  await options.nth(0).click();
  await options.nth(1).click();
  await expect(options.nth(0).locator(".neos-choice")).not.toHaveClass(
    /checked/,
  );
  await expect(options.nth(1).locator(".neos-choice")).toHaveClass(
    /checked/,
  );
  await expect(
    page.locator('[data-testid="duel-select-card-submit"]:visible'),
  ).toBeEnabled();
  await page
    .locator('[data-testid="duel-select-card-group"][data-card-zone="GRAVE"]')
    .getByTestId("duel-select-card-option")
    .click();
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  await expect.poll(() => page.evaluate(() => window.__selected)).toEqual([2]);
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`mixed-zone rows scroll independently and submit cross-zone choices at ${viewport.width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    await setup(page);
    await page.route("**/1000001.webp", (route) =>
      route.fulfill({ path: "neos-assets/card_back.webp" }),
    );
    await page.evaluate(async () => {
      const { displaySelectActionsModal } = await import(
        "/src/ui/Duel/Message/SelectActionsModal/index.tsx"
      );
      const { ygopro } = await import("/src/api/index.ts");
      const cards = [
        ygopro.CardZone.DECK,
        ygopro.CardZone.HAND,
        ygopro.CardZone.GRAVE,
      ].flatMap((zone, group) =>
        Array.from({ length: 9 }, (_, sequence) => ({
          meta: { id: 1000001, data: {}, text: { name: "候选卡" } },
          location: new ygopro.CardLocation({
            controller: 0,
            zone,
            sequence,
          }),
          response: group * 9 + sequence,
        })),
      );
      void displaySelectActionsModal({ min: 3, max: 3, selectables: cards });
    });

    const groups = page.getByTestId("duel-select-card-group");
    await expect(groups).toHaveCount(3);
    await expect(groups.nth(0).getByRole("heading")).toHaveText("卡组");
    await expect(groups.nth(1).getByRole("heading")).toHaveText("手牌");
    await expect(groups.nth(2).getByRole("heading")).toHaveText("墓地");
    const bounds = await groups.evaluateAll((rows) =>
      rows.map((row) => {
        const box = row.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      }),
    );
    expect(bounds[1].top).toBeGreaterThan(bounds[0].bottom);
    expect(bounds[2].top).toBeGreaterThan(bounds[1].bottom);
    const rows = page.getByTestId("duel-select-card-row");
    const scrollViewports = rows.locator("[data-overlayscrollbars-viewport]");
    for (const row of await rows.all()) {
      expect(
        await row
          .locator("[data-overlayscrollbars-viewport]")
          .evaluate((el) => el.scrollWidth > el.clientWidth),
      ).toBe(true);
      const cardTops = await row
        .getByTestId("duel-select-card-option")
        .evaluateAll((cards) =>
          cards.map((card) => card.getBoundingClientRect().top),
        );
      expect(new Set(cardTops).size).toBe(1);
    }

    // 候选本身是键盘可达按钮，滚动条不额外生成翻页按钮。
    await expect(groups.getByRole("button")).toHaveCount(27);
    const handle = groups
      .nth(0)
      .locator(".os-scrollbar-horizontal .os-scrollbar-handle");
    await expect(handle).toBeVisible();
    await handle.hover();
    const start = (await handle.boundingBox())!;
    const dragX = start.x + start.width / 2;
    const dragY = start.y + start.height / 2;
    await page.mouse.move(dragX, dragY);
    await page.mouse.down();
    await page.mouse.move(dragX + 60, dragY, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(() => scrollViewports.nth(0).evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    expect(await scrollViewports.nth(1).evaluate((el) => el.scrollLeft)).toBe(
      0,
    );
    expect(await scrollViewports.nth(2).evaluate((el) => el.scrollLeft)).toBe(
      0,
    );
    const shifted = (await handle.boundingBox())!;
    const shiftedX = shifted.x + shifted.width / 2;
    await page.mouse.move(shiftedX, dragY);
    await page.mouse.down();
    await page.mouse.move(shiftedX - 80, dragY, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(() => scrollViewports.nth(0).evaluate((el) => el.scrollLeft))
      .toBe(0);

    await groups.nth(0).getByTestId("duel-select-card-option").nth(5).click();
    const submit = page.locator(
      '[data-testid="duel-select-card-submit"]:visible',
    );
    await expect(submit).toBeDisabled();
    await groups.nth(1).getByTestId("duel-select-card-option").nth(1).click();
    await expect(submit).toBeDisabled();
    await groups.nth(2).getByTestId("duel-select-card-option").first().click();
    await expect(submit).toBeEnabled();
    await expect(groups.locator(".neos-choice-checked")).toHaveCount(3);
    await page.screenshot({
      path: info.outputPath("mixed-zone-selection.png"),
    });
    await submit.click();
    expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
      3, 5, 10, 18,
    ]);
  });
}

for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`operation history keeps its scrollbar visible and follows appended actions at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await setup(page);
    await page.route("**/1000001.webp", (route) =>
      route.fulfill({ path: "neos-assets/card_back.webp" }),
    );
    await page.evaluate(async () => {
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { historyStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { displayActionHistory } = await import(
        "/src/ui/Duel/Message/ActionHistory/index.tsx"
      );
      const context = getUIContainer().context;
      const from = new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.HAND,
        sequence: 0,
      });
      historyStore.reset();
      for (let i = 0; i < 20; i++) {
        historyStore.putMove(
          context,
          1000001,
          from,
          new ygopro.CardLocation({
            controller: 0,
            zone: ygopro.CardZone.GRAVE,
            sequence: i,
          }),
        );
      }
      displayActionHistory();
    });

    const drawer = page.getByTestId("duel-history-drawer");
    const scrollViewport = drawer.locator("[data-overlayscrollbars-viewport]");
    const distanceFromBottom = () =>
      scrollViewport.evaluate(
        (el) => el.scrollHeight - el.clientHeight - el.scrollTop,
      );
    await expect(drawer.getByText("移动", { exact: true })).toHaveCount(20);
    await expect(drawer.locator(".os-scrollbar-vertical")).toHaveCSS(
      "opacity",
      "1",
    );
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1);
    expect(await scrollViewport.evaluate((el) => el.scrollTop)).toBeGreaterThan(
      0,
    );

    const box = (await scrollViewport.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -500);
    await expect.poll(distanceFromBottom).toBeGreaterThan(200);
    await page.evaluate(async () => {
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { historyStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      historyStore.putTargeted(
        getUIContainer().context,
        1000001,
        new ygopro.CardLocation({
          controller: 0,
          zone: ygopro.CardZone.MZONE,
          sequence: 0,
        }),
      );
    });
    await expect(
      drawer.getByText("被取对象", { exact: true }),
    ).toBeInViewport();
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1);

    await drawer.getByRole("button", { name: "关闭" }).click();
    await expect(drawer).toBeHidden();
    await page.evaluate(async () => {
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { historyStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { displayActionHistory } = await import(
        "/src/ui/Duel/Message/ActionHistory/index.tsx"
      );
      historyStore.putConfirmed(
        getUIContainer().context,
        1000001,
        new ygopro.CardLocation({
          controller: 0,
          zone: ygopro.CardZone.HAND,
          sequence: 0,
        }),
      );
      displayActionHistory();
    });
    await expect(drawer.getByText("展示", { exact: true })).toBeInViewport();
    await expect.poll(distanceFromBottom).toBeLessThanOrEqual(1);
    await page.evaluate(async () => {
      const { historyStore } = await import("/src/stores/index.ts");
      historyStore.reset();
    });
    await expect(drawer.getByText("移动", { exact: true })).toHaveCount(0);
    await expect(drawer.getByText("展示", { exact: true })).toHaveCount(0);
    await expect
      .poll(() => scrollViewport.evaluate((el) => el.scrollTop))
      .toBe(0);
  });
}

for (const width of [1440, 390, 320]) {
  test(`set history preserves the original slot and follows the field perspective at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await setup(page);
    await page.route("**/1000001.webp", (route) =>
      route.fulfill({ path: "neos-assets/card_back.webp" }),
    );
    await page.evaluate(async () => {
      const { getUIContainer } = await import("/src/container/compat.ts");
      const { historyStore } = await import("/src/stores/index.ts");
      const { ygopro } = await import("/src/api/index.ts");
      const { default: set } = await import("/src/service/duel/set.ts");
      const { displayActionHistory } = await import(
        "/src/ui/Duel/Message/ActionHistory/index.tsx"
      );
      historyStore.reset();
      for (const [controller, zone, sequence, code] of [
        [0, ygopro.CardZone.SZONE, 1, 1000001],
        [1, ygopro.CardZone.SZONE, 0, 0],
        [0, ygopro.CardZone.SZONE, 5, 1000001],
        [0, ygopro.CardZone.MZONE, 3, 1000001],
      ]) {
        const location = new ygopro.CardLocation({
          controller,
          zone,
          sequence,
          position: ygopro.CardPosition.FACEDOWN_ATTACK,
        });
        set(getUIContainer(), { code, location });
        // 卡片后续移位，不应改变盖放记录中的位置。
        location.sequence = 4;
      }
      displayActionHistory();
    });

    const drawer = page.getByTestId("duel-history-drawer");
    const items = drawer.getByTestId("duel-history-item");
    await expect(items).toHaveCount(4);
    const own = items.nth(0).getByTestId("duel-history-location");
    const unknown = items.nth(1).getByTestId("duel-history-location");
    await expect(own).toHaveAttribute("aria-label", "我方魔陷区，从左第 2 格");
    await expect(own.locator("i").nth(1)).toHaveAttribute(
      "data-active",
      "true",
    );
    await expect(own.locator("i").first()).toHaveCSS(
      "border-color",
      "rgb(198, 165, 245)",
    );
    await expect(own.locator("i").nth(1)).toHaveCSS(
      "background-color",
      "rgb(198, 165, 245)",
    );
    await expect(unknown).toHaveAttribute(
      "aria-label",
      "对方魔陷区，从左第 5 格",
    );
    await expect(unknown.locator("i").nth(4)).toHaveAttribute(
      "data-active",
      "true",
    );
    await expect(
      items.nth(2).getByText("场地区", { exact: true }),
    ).toBeVisible();
    await expect(items.nth(2).locator("i")).toHaveCount(0);
    await expect(
      items.nth(3).getByTestId("duel-history-location"),
    ).toHaveAttribute("aria-label", "我方怪兽区，从左第 4 格");
    await expect(page.locator(".neos-drawer-content-wrapper")).toHaveCSS(
      "transform",
      "none",
    );
    expect(
      await page.evaluate(async () => {
        const { historyStore } = await import("/src/stores/index.ts");
        return historyStore.historys.map((entry) => [
          entry.card,
          entry.target.sequence,
        ]);
      }),
    ).toEqual([
      [1000001, 1],
      [0, 0],
      [1000001, 5],
      [1000001, 3],
    ]);
    for (const item of await items.all()) {
      expect(
        await item.evaluate((node) => node.scrollWidth - node.clientWidth),
      ).toBeLessThanOrEqual(1);
      const box = (await item.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await page.screenshot({
      path: info.outputPath("set-history-position.png"),
    });

    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.selfType = 2;
    });
    await expect(own).toHaveAttribute("aria-label", "对方魔陷区，从左第 4 格");
    await expect(own.locator("i").nth(3)).toHaveAttribute(
      "data-active",
      "true",
    );
    await expect(unknown).toHaveAttribute(
      "aria-label",
      "我方魔陷区，从左第 1 格",
    );
  });
}

test("right drawers leave the toolbar visible and clickable after resizing", async ({
  page,
}, info) => {
  await setup(page);
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await page.evaluate(async () => {
      const { displayCardListModal } = await import(
        "/src/ui/Duel/Message/CardListModal/index.tsx"
      );
      displayCardListModal({ isZone: true, zone: 4, controller: 0 });
    });
    const drawer = page.getByTestId("duel-card-list-drawer");
    await expect(drawer).toBeVisible();
    await expect
      .poll(async () => {
        const bar = (await page.getByTestId("duel-toolbar").boundingBox())!;
        const box = (await drawer.boundingBox())!;
        return box.y + box.height < bar.y;
      })
      .toBe(true);
    await page.getByTestId("duel-surrender").click();
    await expect(page.getByTestId("duel-surrender-confirm")).toBeVisible();
    await page.keyboard.press("Escape");
    await drawer.getByRole("button", { name: "关闭" }).click();
  }
  await page.evaluate(async () => {
    const { displayActionHistory } = await import(
      "/src/ui/Duel/Message/ActionHistory/index.tsx"
    );
    displayActionHistory();
  });
  const historyDrawer = page.getByTestId("duel-history-drawer");
  await expect(historyDrawer).toBeVisible();
  const bar = (await page.getByTestId("duel-toolbar").boundingBox())!;
  const box = (await historyDrawer.boundingBox())!;
  expect(box.y + box.height).toBeLessThan(bar.y);
  await page.screenshot({ path: info.outputPath("sidebar-toolbar.png") });
});

test("only the server's active player counts down, including background time, and sending a response stops it", async ({
  page,
}) => {
  await setup(page);
  await page.clock.install();
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.timeLimits.set(0, 120);
    matStore.timeLimits.set(1, 90);
  });
  const me = page.locator(
    '[data-testid="duel-player-timer"][data-player="me"]',
  );
  const op = page.locator(
    '[data-testid="duel-player-timer"][data-player="op"]',
  );
  await page.clock.fastForward(5000);
  await expect(me.getByRole("progressbar")).toHaveAttribute(
    "aria-valuetext",
    "02:00",
  );
  await expect(me).toHaveAttribute("data-active", "false");
  await expect(op.getByRole("progressbar")).toHaveAttribute(
    "aria-valuetext",
    "01:25",
  );
  await expect(op).toHaveAttribute("data-active", "true");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.clock.fastForward(20_000);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(op.getByRole("progressbar")).toHaveAttribute(
    "aria-valuetext",
    "01:05",
  );
  await expect(op).toHaveAttribute("data-active", "true");
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    const { sendSocketData } = await import("/src/middleware/socket.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    matStore.timeLimits.set(0, 80);
    sendSocketData(
      getUIContainer().conn,
      new Uint8Array([5, 0, 1, 0, 0, 0, 0]),
    );
  });
  await page.clock.fastForward(10_000);
  await expect(me.getByRole("progressbar")).toHaveAttribute(
    "aria-valuetext",
    "01:20",
  );
  await expect(op.getByRole("progressbar")).toHaveAttribute(
    "aria-valuetext",
    "01:05",
  );
  await expect(me).toHaveAttribute("data-active", "false");
  await expect(op).toHaveAttribute("data-active", "false");
});

test("initialization failure is shown and retry shares one load then succeeds", async ({
  page,
}, info) => {
  await resources(page);
  let attempts = 0;
  let fail = true;
  await page.route("**/sql-wasm.wasm", async (route) => {
    attempts += 1;
    if (fail) await route.fulfill({ status: 503, body: "unavailable" });
    else await route.continue();
  });
  await page.goto("/match");
  await expect(page.getByTestId("connection-status")).toContainText(
    "资源初始化失败",
  );
  await page.getByRole("button", { name: "重新加载资源" }).hover();
  await page.screenshot({ path: info.outputPath("resource-retry.png") });
  expect(attempts).toBe(1);
  fail = false;
  await page.getByRole("button", { name: "重新加载资源" }).click();
  await page.evaluate(async () => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await Promise.all([initializeApp(), initializeApp()]);
  });
  await expect(page.getByTestId("connection-status")).not.toBeVisible();
  expect(attempts).toBe(2);
});

test("connection timeout and retry, background return and server disconnect have explicit states", async ({
  page,
  context,
}, info) => {
  await page.addInitScript(() => localStorage.setItem("language", "br"));
  await setup(page);
  await page.clock.install();
  await page.evaluate(async () => {
    const { connectSrvpro } = await import("/src/ui/Match/util.ts");
    class FakeSocket extends EventTarget {
      static OPEN = 1;
      static CLOSED = 3;
      static CLOSING = 2;
      readyState = 0;
      binaryType = "arraybuffer";
      onopen: Function;
      onclose: Function;
      onerror: Function;
      onmessage: Function;
      constructor(public url: string) {
        super();
        window.__socket = this;
      }
      send() {}
      close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        queueMicrotask(() => this.onclose?.(new Event("close")));
      }
    }
    window.WebSocket = FakeSocket;
    window.__connect = () =>
      connectSrvpro({
        ip: "test.invalid:1234",
        player: "Test",
        passWd: "",
      }).catch((error) => {
        window.__connectError = error.message;
      });
    void window.__connect();
  });
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "connecting",
  );
  await page.screenshot({ path: info.outputPath("connecting.png") });
  await page.clock.fastForward(15_001);
  await expect(page.getByTestId("connection-status")).toContainText("O tempo limite da conexão foi atingido");
  await page.screenshot({ path: info.outputPath("timeout.png") });
  await page.evaluate(() => {
    void window.__connect();
  });
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "connecting",
  );
  await page.evaluate(() => {
    window.__socket.readyState = 1;
    window.__socket.onopen(new Event("open"));
  });
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "joining",
  );
  await page.evaluate(() => {
    window.__socket.onmessage(
      new MessageEvent("message", { data: new Uint8Array([1, 0, 18]).buffer }),
    );
  });
  await expect(page.getByTestId("connection-status")).not.toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByTestId("connection-status")).toContainText(
    "Você voltou ao duelo",
  );
  const status = page.getByTestId("connection-status");
  const dismiss = status.getByRole("button", { name: "Entendi" });
  await dismiss.hover();
  await expect(dismiss).toHaveCSS("background-color", "rgb(255, 233, 171)");
  await expect(dismiss).toHaveCSS("color", "rgb(8, 15, 28)");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    const { chatStore } = await import("/src/stores/index.ts");
    chatStore.sender = 8;
    chatStore.message =
      "发牌姬：遇到了口吐芬芳的低素质玩家？欢迎带截图来社区举报！";
  });
  const notification = page
    .locator(".neos-notification-notice")
    .filter({ hasText: "欢迎带截图来社区举报" });
  await expect
    .poll(async () => {
      const banner = await status.boundingBox();
      const notice = await notification.boundingBox();
      return !!banner && !!notice && notice.y >= banner.y + banner.height;
    })
    .toBe(true);
  await notification.hover();
  const closeChat = notification.getByLabel("Fechar", { exact: true });
  await expect(closeChat).toBeInViewport({ ratio: 1 });
  await expect(closeChat).toHaveCSS("height", "44px");
  await page.screenshot({ path: info.outputPath("chat-phone.png") });
  await closeChat.click();
  await expect(notification).toBeHidden();
  await dismiss.click();
  await expect(status).toBeHidden();
  await context.setOffline(true);
  await expect(status).toContainText("Sem acesso à rede");
  await expect(page.getByTestId("session-unavailable")).toBeVisible();
  await page.screenshot({ path: info.outputPath("offline.png") });
  await context.setOffline(false);
  await expect(status).toBeHidden();
  await page.evaluate(async () => {
    const { displayYesNoModal } = await import(
      "/src/ui/Duel/Message/YesNoModal/index.tsx"
    );
    void displayYesNoModal("断线前的选择");
  });
  await expect(page.getByText("断线前的选择", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.__socket.readyState = 3;
    window.__socket.onclose(new Event("close"));
  });
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "disconnected",
  );
  await expect(status).toContainText("A conexão foi interrompida. Não é mais possível enviar ações neste duelo.");
  await expect(page.getByRole("button", { name: "Voltar ao lobby" })).toBeVisible();
  await expect(
    page.getByText("断线前的选择", { exact: true }),
  ).not.toBeVisible();
  await page.screenshot({ path: info.outputPath("disconnected.png") });
  await page.getByRole("button", { name: "Voltar ao lobby" }).click();
  await expect(page).toHaveURL(/\/match/);
});

test("duel feedback remains readable and closable over the board", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { chatStore, matStore } = await import("/src/stores/index.ts");
    chatStore.sender = 8;
    chatStore.message =
      "发牌姬：遇到了口吐芬芳的低素质玩家？欢迎带截图来社区举报！";
    matStore.error = "请重新选择卡片";
  });
  const toast = page
    .locator(".neos-message-notice-content")
    .filter({ hasText: "请重新选择卡片" });
  const chat = page
    .locator(".neos-notification-notice")
    .filter({ hasText: "欢迎带截图来社区举报" });
  await expect(toast).toHaveCSS("background-color", "rgb(16, 31, 50)");
  await expect(toast).toHaveCSS("border-width", "1px");
  await expect(chat).toHaveCSS("background-color", "rgb(16, 31, 50)");
  await expect(chat.getByText("系统", { exact: true })).toBeVisible();
  await expect(chat.locator(".neos-notification-notice-message")).toHaveCSS(
    "background-color",
    "rgb(25, 51, 76)",
  );
  await chat.hover();
  await page.screenshot({
    path: info.outputPath("duel-feedback.png"),
    animations: "disabled",
  });
  await chat.screenshot({ path: info.outputPath("system-chat.png") });
  const close = chat.getByLabel("关闭", { exact: true });
  await close.focus();
  await close.press("Enter");
  await expect(chat).toBeHidden();
  await expect(toast).toBeHidden();
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.unimplemented = 254;
  });
  const error = page
    .getByRole("alert")
    .filter({ hasText: "暂不支持的决斗消息（编号 254）" });
  await expect(error).toHaveCSS("background-color", "rgb(66, 38, 50)");
  await page.screenshot({ path: info.outputPath("duel-error.png") });
  await error.getByRole("button").click();
  await expect(page).toHaveURL(/\/match/);
  expect(await page.evaluate(() => window.__sent)).toContainEqual([1, 0, 20]);
});

test("card images and the local card back load as WebP", async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const { getCardImgUrl } = await import("/src/api/index.ts");
    return [
      getCardImgUrl(46986414),
      getCardImgUrl(0),
      getCardImgUrl(46986414, true),
    ];
  });
  expect(result.every((url) => url.endsWith(".webp"))).toBe(true);
  const response = await page.request.get(result[1]);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/webp");
});

test("multi-card prompts still keep multiple selections", async ({ page }) => {
  await setup(page);
  await openSelection(page, 2);
  const options = page.getByTestId("duel-select-card-option");
  await options.nth(0).click();
  await options.nth(1).click();
  await expect(options.locator(".neos-choice-checked")).toHaveCount(2);
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  expect(await page.evaluate(() => window.__sent.at(-1).slice(3))).toEqual([
    2, 0, 1,
  ]);
});

test("disconnect clears pending dialogs and drawers without closing the next game's prompt", async ({
  page,
}) => {
  await setup(page);
  await openSelection(page);
  await page.evaluate(async () => {
    const { displayYesNoModal } = await import(
      "/src/ui/Duel/Message/YesNoModal/index.tsx"
    );
    const { displayActionHistory } = await import(
      "/src/ui/Duel/Message/ActionHistory/index.tsx"
    );
    window.__oldPromptFinished = false;
    void displayYesNoModal("上一局的选择").then(() => {
      window.__oldPromptFinished = true;
    });
    displayActionHistory();
  });
  await expect(page.getByText("上一局的选择", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { disconnectSession } = await import("/src/ui/Match/util.ts");
    const { displayYesNoModal } = await import(
      "/src/ui/Duel/Message/YesNoModal/index.tsx"
    );
    disconnectSession();
    // 在旧 Promise 的 continuation 执行前打开新提示，防止旧清理误关新弹窗。
    window.__newPromptFinished = false;
    void displayYesNoModal("新一局的选择").then(() => {
      window.__newPromptFinished = true;
    });
  });
  await expect(
    page.getByText("上一局的选择", { exact: true }),
  ).not.toBeVisible();
  await expect(
    page.locator('[data-testid="duel-select-cards-modal"]:visible'),
  ).toHaveCount(0);
  await expect(page.getByTestId("duel-history-drawer")).not.toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__oldPromptFinished))
    .toBe(true);
  await expect.poll(() => page.evaluate(() => window.__selected)).toEqual([]);
  await expect(page.getByText("新一局的选择", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__newPromptFinished)).toBe(false);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await page.getByTestId("duel-yesno-yes").click();
  await expect
    .poll(() => page.evaluate(() => window.__newPromptFinished))
    .toBe(true);
  expect(await page.evaluate(() => window.__sent.length)).toBe(1);
});

test("duel result replaces pending choices and is cleared on returning to the lobby", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { displayYesNoModal } = await import(
      "/src/ui/Duel/Message/YesNoModal/index.tsx"
    );
    void displayYesNoModal("尚未完成的发动确认");
    const { default: win } = await import("/src/service/duel/win.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    window.__winFinished = false;
    void win(getUIContainer(), { win_player: 0, reason: 0 }).then(() => {
      window.__winFinished = true;
    });
  });
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await expect(
    page.getByText("尚未完成的发动确认", { exact: true }),
  ).not.toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, "", "/match");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__winFinished)).toBe(true);
  await page.evaluate(() => {
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("duel-end-modal")).not.toBeVisible();
  await expect(
    page.locator('[data-testid="duel-yesno-modal"]:visible'),
  ).toHaveCount(0);
});

test("time bars appear per player as readings arrive and keep the inactive balance", async ({
  page,
}, info) => {
  await setup(page);
  const timers = page.getByTestId("duel-player-timer");
  const players = page.getByTestId("duel-player-life");
  await expect(players).toHaveCount(2);
  await expect(timers).toHaveCount(0);
  await page.evaluate(async () => {
    const { default: handleSocketMessage } = await import(
      "/src/service/onSocketMessage.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { matStore, roomStore } = await import("/src/stores/index.ts");
    roomStore.players = [
      { name: "我方", isMe: true },
      { name: "对方", isMe: false },
    ];
    matStore.initInfo.set(0, { life: 8000 });
    matStore.initInfo.set(1, { life: 8000 });
    const packet = new Uint8Array(23);
    packet.set([21, 0, 18]);
    new DataView(packet.buffer).setUint16(21, 180, true);
    await handleSocketMessage(
      getUIContainer(),
      new MessageEvent("message", { data: packet.buffer }),
    );
  });
  await expect(players).toHaveText(["对方8000", "我方8000"]);
  await expect(timers).toHaveCount(0);
  for (const player of await players.all()) {
    expect(
      await player.evaluate(
        (el) =>
          el.getBoundingClientRect().height ===
          el.firstElementChild!.getBoundingClientRect().height,
      ),
    ).toBe(true);
  }
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await page.evaluate(async () => {
    const { default: handleSocketMessage } = await import(
      "/src/service/onSocketMessage.ts"
    );
    const { getUIContainer } = await import("/src/container/compat.ts");
    await handleSocketMessage(
      getUIContainer(),
      new MessageEvent("message", {
        data: new Uint8Array([5, 0, 24, 0, 0, 120, 0]).buffer,
      }),
    );
  });
  const me = players.filter({ hasText: "我方" }).getByRole("progressbar");
  const op = players.filter({ hasText: "对方" }).getByRole("progressbar");
  await expect(me).toHaveAttribute("aria-valuetext", "02:00");
  await expect(timers).toHaveCount(1);
  await expect(op).toHaveCount(0);
  const myFill = me.locator("div");
  await expect(myFill).toHaveCSS("background-color", "rgb(255, 218, 130)");
  const initialWidth = (await myFill.boundingBox())!.width;
  await page.clock.fastForward(5000);
  await expect(me).toHaveAttribute("aria-valuetext", "01:55");
  expect((await myFill.boundingBox())!.width).toBeLessThan(initialWidth);
  await expect(me).toHaveAttribute("aria-valuenow", "115");
  await expect(me).toHaveAttribute("aria-valuemax", "180");

  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.timeLimits.set(1, 90);
  });
  await expect(timers).toHaveCount(2);
  await expect(myFill).toHaveCSS("background-color", "rgb(140, 167, 182)");
  await expect(op.locator("div")).toHaveCSS(
    "background-color",
    "rgb(255, 218, 130)",
  );
  await page.clock.fastForward(3000);
  await expect(op).toHaveAttribute("aria-valuetext", "01:27");
  await expect(me).toHaveAttribute("aria-valuetext", "01:55");
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    for (const timer of await timers.all()) {
      await expect(timer).toBeInViewport();
      const rect = await timer.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(136);
      const bar = await timer.getByRole("progressbar").boundingBox();
      expect(bar!.height).toBeGreaterThanOrEqual(5);
      expect(rect!.height).toBe(6);
      await expect(timer).toHaveText("");
    }
    await page.screenshot({
      path: info.outputPath(`time-bars-${viewport.width}.png`),
    });
  }
  await page.evaluate(async () => {
    const { roomStore } = await import("/src/stores/index.ts");
    roomStore.timeLimit = 0;
  });
  await expect(timers).toHaveCount(0);
  await expect(players).toHaveText(["对方8000", "我方8000"]);
});

async function connectFakeSession(page: Page) {
  await page.evaluate(async () => {
    const { connectSrvpro } = await import("/src/ui/Match/util.ts");
    class FakeSocket {
      static OPEN = 1;
      static CLOSED = 3;
      static CLOSING = 2;
      readyState = 0;
      onopen: Function;
      onclose: Function;
      onmessage: Function;
      onerror: Function;
      constructor() {
        window.__socket = this;
        queueMicrotask(() => {
          this.readyState = 1;
          this.onopen?.(new Event("open"));
          this.onmessage?.(
            new MessageEvent("message", {
              data: new Uint8Array([1, 0, 18]).buffer,
            }),
          );
        });
      }
      send(data: Uint8Array) {
        window.__sent.push([...data]);
      }
      close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        queueMicrotask(() => this.onclose?.(new Event("close")));
      }
    }
    window.WebSocket = FakeSocket;
    await connectSrvpro({
      ip: "test.invalid:1234",
      player: "Test",
      passWd: "",
    });
    window.__sent = [];
  });
}

test("spectators exit locally without sending a surrender packet", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "br"));
  await setup(page);
  await connectFakeSession(page);
  await page.evaluate(async () => {
    const { matStore, roomStore } = await import("/src/stores/index.ts");
    matStore.selfType = 3;
    roomStore.selfType = 100;
  });
  await page.getByRole("button", { name: "Histórico de ações" }).click();
  await expect(page.getByTestId("duel-history-drawer")).toContainText("Histórico de ações");
  await expect(page.getByTestId("duel-leave")).toHaveText("Sair do modo espectador");
  await expect(page.getByTestId("duel-surrender")).toHaveCount(0);
  await page.getByTestId("duel-leave").click();
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  expect(await page.evaluate(() => window.__socket.readyState)).toBe(3);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

for (const mode of ["disconnect", "disabled"] as const) {
  test(`hand shuffle hides revealed cards and closes gaps after a transfer (${mode})`, async ({
    page,
  }) => {
    await setup(page);
    await connectFakeSession(page);
    const start = new YGOProMsgStart().fromPartial({
      playerType: 0,
      startLp0: 8000,
      startLp1: 8000,
      player0: { deckCount: 1, extraCount: 0 },
      player1: { deckCount: 3, extraCount: 0 },
    });
    const packet = new YGOProStocGameMsg()
      .fromPartial({ msg: start })
      .toFullPayload();
    await page.evaluate(
      async ({ bytes, mode }) => {
        const { settingStore } = await import(
          "/src/stores/settingStore/index.ts"
        );
        settingStore.animation.enabled = mode !== "disabled";
        const send = (data: number[]) =>
          window.__socket.onmessage(
            new MessageEvent("message", { data: Uint8Array.from(data).buffer }),
          );
        send(bytes);
        // 对方抽三张（首张已知），移交中间一张后切洗剩余两张。
        send([16, 0, 1, 90, 1, 3, 65, 66, 15, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        send([18, 0, 1, 50, 0, 0, 0, 0, 1, 2, 1, 2, 0, 2, 0, 2, 0, 0, 0, 0]);
        send([12, 0, 1, 33, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
      },
      { bytes: [...packet], mode },
    );

    const hand = '[data-card-zone="HAND"][data-card-controller="1"]';
    if (mode === "disconnect") {
      await page.waitForFunction((hand) => {
        if (
          !document.querySelector(
            hand + '[data-card-code="1000001"][data-card-shuffling="true"]',
          )
        )
          return false;
        window.__socket.readyState = 3;
        window.__socket.onclose(new Event("close"));
        return true;
      }, hand);
    }
    await expect(
      page.locator(hand + '[data-card-code="0"][data-card-shuffling="false"]'),
    ).toHaveCount(2);
    for (const slot of [0, 1]) {
      const card = page.locator(hand + `[data-card-sequence="${slot}"]`);
      await expectCardFace(card, false);
      await expect(card).toHaveCSS("z-index", String(slot));
      const x = await card.evaluate(
        (el) => new DOMMatrix(getComputedStyle(el).transform).e,
      );
      expect(x).toBeCloseTo(slot === 0 ? -39.7 : 39.7, 1);
    }
  });
}

test("server close preserves the result and a downloadable replay after returning to lobby", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "br"));
  await setup(page);
  await connectFakeSession(page);
  await page.evaluate(async () => {
    // 原始协议的 WIN 帧，断线时仍应保留已接收的录像。
    window.__socket.onmessage(
      new MessageEvent("message", {
        data: new Uint8Array([4, 0, 1, 5, 0, 0]).buffer,
      }),
    );
  });
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await page.evaluate(() => {
    window.__socket.readyState = 3;
    window.__socket.onclose(new Event("close"));
  });
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
  const downloaded = page.waitForEvent("download");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Salvar replay", exact: true })
    .click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toMatch(/\.neos\.yrp3d$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  expect([...Buffer.concat(chunks)]).toEqual([5, 2, 0, 0, 0, 0, 0]);
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await expect(page.getByTestId("save-replay")).toHaveText("Salvar replay do último duelo");
  const secondDownload = page.waitForEvent("download");
  await page.getByTestId("save-replay").click();
  expect((await secondDownload).suggestedFilename()).toBe(
    download.suggestedFilename(),
  );
});

test("saving at the result waits for server decks and keeps them after disconnect", async ({
  page,
}, info) => {
  await setup(page);
  await connectFakeSession(page);
  await page.evaluate(async () => {
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    settingStore.animation.enabled = false;
    const start = new Uint8Array(21);
    const view = new DataView(start.buffer);
    view.setUint16(0, 19, true);
    start.set([1, 4, 1], 2);
    view.setUint32(5, 8000, true);
    view.setUint32(9, 8000, true);
    [40, 15, 40, 15].forEach((size, index) =>
      view.setUint16(13 + index * 2, size, true),
    );
    const packets = new Uint8Array(27);
    packets.set(start);
    packets.set([4, 0, 1, 5, 0, 0], 21);
    window.__socket.onmessage(
      new MessageEvent("message", { data: packets.buffer }),
    );
  });
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  const downloaded = page.waitForEvent("download");
  const save = page.getByRole("dialog").locator("button.neos-btn-primary");
  await save.click();
  await expect(save).toHaveClass(/loading/);
  const decks = [
    {
      name: "Alpha",
      main: Array(40).fill(46986414),
      extra: Array(15).fill(23995346),
    },
    {
      name: "Beta",
      main: Array(40).fill(89631139),
      extra: Array(15).fill(23995346),
    },
  ];
  await page.evaluate(
    (bytes) => {
      const wire = new Uint8Array(bytes.length + 3);
      new DataView(wire.buffer).setUint16(0, bytes.length + 1, true);
      wire[2] = 23;
      wire.set(bytes, 3);
      window.__socket.onmessage(
        new MessageEvent("message", { data: wire.buffer }),
      );
      window.__socket.readyState = 3;
      window.__socket.onclose(new Event("close"));
    },
    [...serverReplayPayload(true, decks)],
  );
  const download = await downloaded;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const bytes = [...Buffer.concat(chunks)];
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  const saved = await page.evaluate(async (bytes) => {
    const { parseYrp3dRecords } = await import("/src/api/ocgcore/replay.ts");
    const { extractReplayDecks } = await import(
      "/src/api/ocgcore/replayDecks.ts"
    );
    const data = Uint8Array.from(bytes).buffer;
    return {
      records: parseYrp3dRecords(data).map((record) => record.func),
      decks: await extractReplayDecks(data),
    };
  }, bytes);
  expect(saved.records).toEqual([4, 5, 231]);
  for (let index = 0; index < 2; index++) {
    expect(saved.decks[index]).toMatchObject({
      game: 1,
      complete: true,
      player: decks[index].name,
      main: decks[index].main,
      extra: decks[index].extra,
    });
  }
  const secondDownload = page.waitForEvent("download");
  await page.getByTestId("save-replay").click();
  const second = await secondDownload;
  await second.saveAs(info.outputPath("server-decks.neos.yrp3d"));
  expect(second.suggestedFilename()).toBe(download.suggestedFilename());
});

test("field cards show live stats, levels and counters with MDPro3 change colors and hide private cards", async ({
  page,
}, info) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { genCard } = await import("/src/service/utils/genCard.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { TYPE_MONSTER, TYPE_XYZ, TYPE_LINK } = await import(
      "/src/common.ts"
    );
    const make = (uuid: string, seq: number, type: number, controller = 0) =>
      genCard({
        uuid,
        code: 46986414,
        meta: {
          id: 46986414,
          data: { type, atk: 2500, def: 2100, level: 7 },
          text: { name: uuid },
        },
        location: new ygopro.CardLocation({
          controller,
          zone: ygopro.CardZone.MZONE,
          sequence: seq,
          position: ygopro.CardPosition.FACEUP_ATTACK,
        }),
        counters: {},
        idleInteractivities: [],
        selectInfo: { selectable: false, selected: false },
        targeted: false,
        isToken: false,
        status: 0,
      });
    cardStore.inner = [
      make("normal", 0, TYPE_MONSTER),
      make("xyz", 2, TYPE_MONSTER | TYPE_XYZ),
      make("link", 4, TYPE_MONSTER | TYPE_LINK),
      make("opponent", 1, TYPE_MONSTER, 1),
      make("hidden", 3, TYPE_MONSTER, 1),
    ];
    cardStore.inner[4].location.position = ygopro.CardPosition.FACEDOWN_DEFENSE;
    const { default: handle } = await import("/src/service/onSocketMessage.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    window.__updateStats = async (
      seq: number,
      flags: number,
      values: number[],
    ) => {
      const payload = new Uint8Array(8 + values.length * 4);
      const dv = new DataView(payload.buffer);
      dv.setUint32(0, payload.length, true);
      dv.setUint32(4, flags, true);
      values.forEach((v, i) => dv.setInt32(8 + i * 4, v, true));
      const wire = new Uint8Array(7 + payload.length);
      new DataView(wire.buffer).setUint16(0, wire.length - 2, true);
      wire.set([1, 7, 0, 4, seq], 2);
      wire.set(payload, 7);
      await handle(
        getUIContainer(),
        new MessageEvent("message", { data: wire.buffer }),
      );
    };
    await window.__updateStats(0, 0x10 | 0x100 | 0x200 | 0x20000, [
      8,
      3000,
      1800,
      1,
      (3 << 16) | 1,
    ]);
    await window.__updateStats(2, 0x20, [4]);
    await window.__updateStats(4, 0x800000, [3, 0]);
  });
  const normal = page.locator('[data-card-uuid="normal"]');
  await expect(normal.getByTestId("field-card-atk")).toHaveText("3000");
  await expect(normal.getByTestId("field-card-atk")).toHaveAttribute(
    "data-change",
    "up",
  );
  await expect(normal.getByTestId("field-card-atk")).toHaveCSS(
    "color",
    "rgb(89, 216, 255)",
  );
  await expect(normal.getByTestId("field-card-def")).toHaveAttribute(
    "data-change",
    "down",
  );
  await expect(normal.getByTestId("field-card-def")).toHaveCSS(
    "color",
    "rgb(255, 121, 121)",
  );
  await expect(normal.getByTestId("field-card-level")).toHaveText("8");
  await expect(normal.getByTestId("field-card-counter")).toHaveText("3");
  await expect(
    page.locator('[data-card-uuid="xyz"]').getByTestId("field-card-level"),
  ).toHaveText("4");
  await expect(
    page.locator('[data-card-uuid="link"]').getByTestId("field-card-level"),
  ).toHaveText("3");
  await expect(
    page.locator('[data-card-uuid="link"]').getByTestId("field-card-def"),
  ).toHaveCount(0);
  await expect(
    page.locator('[data-card-uuid="hidden"]').getByTestId("field-card-info"),
  ).toHaveCount(0);
  await expect(
    normal.getByTestId("field-card-level").locator('svg[data-icon="level"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-card-uuid="xyz"] svg[data-icon="rank"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-card-uuid="link"] svg[data-icon="link"]'),
  ).toBeVisible();
  expect(await normal.getByTestId("field-card-info").innerText()).not.toMatch(
    /ATK|DEF|LINK|阶/,
  );
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("field-stats.png") });
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { callCardMove } = await import(
      "/src/ui/Duel/PlayMat/Card/index.tsx"
    );
    cardStore.inner[0].location.position = ygopro.CardPosition.FACEUP_DEFENSE;
    await callCardMove("normal");
    await window.__updateStats(
      0,
      0x10 | 0x100 | 0x200 | 0x20000,
      [7, 2500, 2100, 0],
    );
  });
  await expect(normal.getByTestId("field-card-atk")).toHaveAttribute(
    "data-change",
    "normal",
  );
  await expect(normal.getByTestId("field-card-counter")).toHaveCount(0);
  await expect(normal.getByTestId("field-card-def")).toHaveAttribute(
    "data-emphasis",
    "true",
  );
  await page.screenshot({ path: info.outputPath("field-stats-defense.png") });
});

test("late close after a handled WIN keeps the ended session quiet", async ({
  page,
}) => {
  await setup(page);
  await connectFakeSession(page);
  const phase = await page.evaluate(async () => {
    const { trainingStore } = await import("/src/stores/index.ts");
    const { connectionStore } = await import("/src/stores/connectionStore.ts");
    // Saving on training exit consumes WIN without waiting on a result modal.
    trainingStore.savingReplay = true;
    const socket = window.__socket;
    socket.readyState = 3;
    socket.onmessage(
      new MessageEvent("message", {
        data: new Uint8Array([4, 0, 1, 5, 0, 0]).buffer,
      }),
    );
    socket.onerror(new Event("error"));
    await new Promise(requestAnimationFrame);
    socket.onclose(new Event("close"));
    trainingStore.savingReplay = false;
    return connectionStore.phase;
  });
  expect(phase).toBe("ended");
  await expect(page.getByTestId("connection-status")).toHaveCount(0);
});

test("a buffered clock update followed by WIN still reaches replay and result when the server closes immediately", async ({
  page,
}) => {
  await setup(page);
  await connectFakeSession(page);
  await page.evaluate(() => {
    window.__socket.onmessage(
      new MessageEvent("message", {
        data: new Uint8Array([5, 0, 24, 0, 0, 120, 0, 4, 0, 1, 5, 0, 0]).buffer,
      }),
    );
    window.__socket.readyState = 3;
    window.__socket.onclose(new Event("close"));
  });
  await expect(page.getByTestId("duel-end-modal")).toBeVisible();
  await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const { replayStore } = await import("/src/stores/index.ts");
      return replayStore.encode().map((buffer) => [...new Uint8Array(buffer)]);
    }),
  ).toEqual([[5, 2, 0, 0, 0, 0, 0]]);
});

test("available chain mode asks at non-hint timings and preserves forced effects", async ({
  page,
}) => {
  await setup(page);
  const control = page.getByTestId("duel-chain-setting");
  await control.click();
  await page.getByTestId("duel-chain-setting-available").click();
  await expect(control).toHaveAttribute("data-chain-setting", "available");
  const sendChain = async (
    mode: number,
    count: number,
    forced = false,
    special = 0,
  ) => {
    await page.evaluate(
      async ({ mode, count, forced, special }) => {
        const { matStore } = await import("/src/stores/index.ts");
        const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
        const { getUIContainer } = await import("/src/container/compat.ts");
        const { ygopro } = await import("/src/api/index.ts");
        const { default: selectChain } = await import(
          "/src/service/duel/selectChain.ts"
        );
        resetDuelDialogs();
        window.__sent = [];
        matStore.chainSetting = mode;
        void selectChain(getUIContainer(), {
          special_count: special,
          hint0: 0,
          hint1: 0,
          chains: Array.from({ length: count }, (_, i) => ({
            code: 46986414,
            response: 7 + i,
            forced,
            location: new ygopro.CardLocation({
              controller: 0,
              zone: ygopro.CardZone.MZONE,
              sequence: i,
            }),
          })),
        });
      },
      { mode, count, forced, special },
    );
  };
  const modal = page.locator('[data-testid="duel-select-cards-modal"]:visible');
  const sent = () => page.evaluate(() => window.__sent);
  await sendChain(3, 1);
  await expect(modal).toBeVisible();
  // Waiting past the phase animation duration must never decline an effect.
  await page.waitForTimeout(800);
  expect(await sent()).toEqual([]);
  await expect(modal.locator(".neos-choice-checked")).toHaveCount(1);
  await expect(
    page.locator('[data-testid="duel-select-card-submit"]:visible'),
  ).toBeEnabled();
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  expect((await sent()).at(-1).slice(2)).toEqual([1, 7, 0, 0, 0]);
  for (const mode of [1, 2, 3]) {
    await sendChain(mode, 0);
    await expect.poll(sent).toEqual([[5, 0, 1, 255, 255, 255, 255]]);
  }
  for (const special of [0, 1]) {
    await sendChain(0, 0, false, special);
    await expect(page.getByTestId("duel-yesno-yes")).toBeVisible();
    await expect(
      page.getByText("没有卡片可以连锁。", { exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("duel-yesno-no")).toHaveCount(0);
    expect(await sent()).toEqual([]);
    await page.getByTestId("duel-yesno-yes").click();
    await expect.poll(sent).toEqual([[5, 0, 1, 255, 255, 255, 255]]);
    await expect(page.getByTestId("duel-yesno-yes")).not.toBeVisible();
  }
  for (const mode of [1, 2]) {
    await sendChain(mode, 1);
    await expect.poll(sent).toEqual([[5, 0, 1, 255, 255, 255, 255]]);
  }
  for (const [mode, special] of [
    [0, 0],
    [2, 1],
    [3, 0],
  ]) {
    await sendChain(mode, 2, false, special);
    await expect(modal).toBeVisible();
    expect(await sent()).toEqual([]);
    await page
      .locator('[data-testid="duel-select-card-cancel"]:visible')
      .click();
    await expect.poll(sent).toEqual([[5, 0, 1, 255, 255, 255, 255]]);
  }
  for (const mode of [1, 3]) {
    for (const count of [1, 2]) {
      await sendChain(mode, count, true);
      await expect(modal).toBeVisible();
      await expect(
        page.locator('[data-testid="duel-select-card-cancel"]:visible'),
      ).not.toBeVisible();
      expect(await sent()).toEqual([]);
      if (count > 1)
        await modal.getByTestId("duel-select-card-option").first().click();
      await expect(modal.locator(".neos-choice-checked")).toHaveCount(1);
      await expect(page.getByTestId("duel-select-card-submit")).toBeEnabled();
      await page.getByTestId("duel-select-card-submit").click();
      await expect.poll(sent).toEqual([[5, 0, 1, 7, 0, 0, 0]]);
    }
  }
});

test("empty ALL chain confirmation allows clock updates and settles when the duel resets", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: handle } = await import("/src/service/onSocketMessage.ts");
    matStore.chainSetting = 0;
    window.__chainDone = false;
    // 空连锁询问后立即到达对方计时消息，弹窗不能阻塞后续网络消息。
    void handle(
      getUIContainer(),
      new MessageEvent("message", {
        data: new Uint8Array([
          13, 0, 1, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 24, 1, 0, 90, 0,
        ]).buffer,
      }),
    ).then(() => {
      window.__chainDone = true;
    });
  });
  await expect(page.getByTestId("duel-yesno-yes")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__chainDone)).toBe(true);
  expect(
    await page.evaluate(async () => {
      const { matStore } = await import("/src/stores/index.ts");
      return [matStore.timeLimits.activePlayer, matStore.timeLimits.op];
    }),
  ).toEqual([1, 90]);
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs(true);
  });
  await expect(page.getByTestId("duel-yesno-yes")).not.toBeVisible();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
});

test("phase banners show DP and SP in order, send no response and clear on disconnect", async ({
  page,
}, info) => {
  await setup(page);
  // 截图耗时不应让测试错过短暂显示的阶段。
  await page.clock.install({ time: new Date("2026-10-24T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-10-24T00:00:01Z"));
  const duration = await page.evaluate(async () => {
    const { default: handle } = await import("/src/service/duel/gameMsg.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { presentationDuration } = await import(
      "/src/infra/duelAnimation.ts"
    );
    const { PHASE_BANNER_DURATION } = await import(
      "/src/ui/Duel/PlayMat/PhaseBanner/index.tsx"
    );
    const phases = ygopro.StocGameMessage.MsgNewPhase.PhaseType;
    window.__phaseDone = false;
    window.__phases = [];
    window.__showPhase = (name: string) =>
      handle(getUIContainer(), {
        stoc_game_msg: {
          gameMsg: "new_phase",
          new_phase: { phase_type: phases[name] },
        },
      });
    void (async () => {
      for (const phase of ["DRAW", "STANDBY", "MAIN1"]) {
        await window.__showPhase(phase);
        window.__phases.push(phase);
      }
      window.__phaseDone = true;
    })();
    return presentationDuration(PHASE_BANNER_DURATION);
  });
  const banner = page.getByTestId("duel-phase-banner");
  await expect(banner).toHaveAttribute("data-phase", "DP");
  await expect(banner).toHaveCSS("pointer-events", "none");
  await page.screenshot({ path: info.outputPath("draw-phase.png") });
  await page.clock.runFor(duration);
  await expect(banner).toHaveAttribute("data-phase", "SP");
  await page.clock.runFor(duration);
  await expect(banner).toHaveAttribute("data-phase", "M1");
  await page.clock.runFor(duration);
  await expect.poll(() => page.evaluate(() => window.__phaseDone)).toBe(true);
  await expect(banner).not.toBeVisible();
  expect(await page.evaluate(() => window.__phases)).toEqual([
    "DRAW",
    "STANDBY",
    "MAIN1",
  ]);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  // A reset cancels both the display and its pending wait immediately.
  await page.evaluate(async () => {
    window.__phaseDone = false;
    void window.__showPhase("END").then(() => {
      window.__phaseDone = true;
    });
  });
  await expect(banner).toHaveAttribute("data-phase", "EP");
  await page.evaluate(async () => {
    const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
    resetDuelDialogs(true);
  });
  await expect(banner).not.toBeVisible();
  expect(await page.evaluate(() => window.__phaseDone)).toBe(true);
  await page.evaluate(() => window.__showPhase("DAMAGE"));
  await expect(banner).not.toBeVisible();
});

test("xyz material badges track attached cards, detachments and controller changes", async ({
  page,
}, info) => {
  await setup(page);
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { TYPE_MONSTER, TYPE_XYZ } = await import("/src/common.ts");
    const make = (
      uuid: string,
      controller: number,
      overlay = false,
      sequence = 2,
    ) => ({
      uuid,
      code: 46986414,
      meta: {
        id: 46986414,
        data: { type: TYPE_MONSTER | TYPE_XYZ, rank: 4, atk: 2500, def: 2100 },
        text: { name: uuid },
      },
      location: new ygopro.CardLocation({
        controller,
        zone: ygopro.CardZone.MZONE,
        sequence,
        position: ygopro.CardPosition.FACEUP_ATTACK,
        is_overlay: overlay,
        overlay_sequence: Number(uuid.at(-1)) || 0,
      }),
      counters: {},
      idleInteractivities: [],
      selectInfo: { selectable: false, selected: false },
      targeted: false,
      isToken: false,
      status: 0,
    });
    cardStore.inner = [
      make("xyz", 0),
      make("opponent-xyz", 1),
      make("material0", 0, true),
      make("material1", 0, true),
      make("other-material", 1, true),
      make("different-zone", 0, true, 4),
    ];
  });
  const host = page.locator('[data-card-uuid="xyz"]');
  const opponent = page.locator('[data-card-uuid="opponent-xyz"]');
  await expect(host.getByTestId("field-card-materials")).toHaveText("2");
  await expect(opponent.getByTestId("field-card-materials")).toHaveText("1");
  await expect(
    page.locator('[data-card-uuid="material0"]').getByTestId("field-card-info"),
  ).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath("xyz-materials.png") });
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { default: move } = await import("/src/service/duel/move.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const material = cardStore.inner.find((c) => c.uuid === "material0");
    await move(getUIContainer(), {
      code: material.code,
      from: material.location,
      to: new ygopro.CardLocation({
        controller: 0,
        zone: ygopro.CardZone.GRAVE,
        sequence: 0,
        position: ygopro.CardPosition.FACEUP_ATTACK,
      }),
      reason: 0,
    });
  });
  await expect(host.getByTestId("field-card-materials")).toHaveText("1");
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    cardStore.inner.find((c) => c.uuid === "material1").location.controller = 1;
  });
  await expect(host.getByTestId("field-card-materials")).toHaveText("0");
  await expect(opponent.getByTestId("field-card-materials")).toHaveText("2");
  await page.evaluate(async () => {
    const { cardStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    cardStore.inner.find((c) => c.uuid === "xyz").location.position =
      ygopro.CardPosition.FACEDOWN_DEFENSE;
  });
  await expect(host.getByTestId("field-card-materials")).toHaveCount(0);
});

test("spectator names stay with their decks when first turn changes seats", async ({
  page,
}) => {
  const seats = [
    { name: "Alice", deckCount: 40, extraCount: 5, life: 8000 },
    { name: "Bob", deckCount: 55, extraCount: 15, life: 6500 },
  ];
  await setup(page);
  await page.evaluate(async (seats) => {
    const { roomStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    roomStore.selfType = ygopro.StocTypeChange.SelfType.OBSERVER;
    roomStore.players = seats.map(({ name }) => ({ name, state: 0 }));
  }, seats);
  for (const first of [1, 0]) {
    const msg = new YGOProMsgStart().fromPartial({
      playerType: 0x10 | first,
      startLp0: seats[first].life,
      startLp1: seats[1 - first].life,
      player0: seats[first],
      player1: seats[1 - first],
    });
    const packet = new YGOProStocGameMsg().fromPartial({ msg }).toFullPayload();
    await page.evaluate(
      async (bytes) => {
        const { default: receive } = await import(
          "/src/service/onSocketMessage.ts"
        );
        const { getUIContainer } = await import("/src/container/compat.ts");
        await receive(
          getUIContainer(),
          new MessageEvent("message", { data: Uint8Array.from(bytes).buffer }),
        );
      },
      [...packet],
    );

    for (const { name, deckCount, extraCount, life } of seats) {
      const side = await page
        .getByTestId("duel-player-life")
        .filter({ hasText: name })
        .getAttribute("data-player");
      await expect(
        page.locator(`[data-testid="duel-player-life-value"][data-player="${side}"]`),
      ).toHaveText(String(life));
      const decks = page.locator(
        `[data-player="${side}"] [data-testid="duel-zone-count"]:is([data-zone="DECK"], [data-zone="EXTRA"])`,
      );
      await expect(decks, name).toHaveText([
        String(deckCount),
        String(extraCount),
      ]);
    }
  }
});

test("spectator life bars show both seats and keep player names in participant view", async ({
  page,
}) => {
  await setup(page);
  const bottom = page.locator(
    '[data-testid="duel-player-life"][data-player="me"]',
  );
  const top = page.locator(
    '[data-testid="duel-player-life"][data-player="op"]',
  );
  await page.evaluate(async () => {
    const { roomStore, matStore } = await import("/src/stores/index.ts");
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: typeChange } = await import(
      "/src/service/room/typeChange.ts"
    );
    roomStore.players = [
      { name: "First seat", state: 0, isMe: true },
      { name: "Second seat", state: 0, isMe: false },
    ];
    typeChange(getUIContainer(), {
      msg: "stoc_type_change",
      stoc_type_change: {
        is_host: false,
        self_type: ygopro.StocTypeChange.SelfType.OBSERVER,
      },
    });
    matStore.selfType = ygopro.StocGameMessage.MsgStart.PlayerType.Observer;
  });
  await expect(bottom.getByText("First seat", { exact: true })).toBeVisible();
  await expect(top.getByText("Second seat", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(async () => {
      const { roomStore } = await import("/src/stores/index.ts");
      return roomStore.players.some((player) => player?.isMe);
    }),
  ).toBe(false);

  // 名称晚于观战身份到达时，也应更新对应席位。
  await page.evaluate(async () => {
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: enter } = await import(
      "/src/service/room/hsPlayerEnter.ts"
    );
    enter(getUIContainer(), {
      msg: "stoc_hs_player_enter",
      stoc_hs_player_enter: {
        pos: 0,
        name: "Updated first seat",
      },
    });
  });
  await expect(
    bottom.getByText("Updated first seat", { exact: true }),
  ).toBeVisible();
  await expect(top.getByText("Second seat", { exact: true })).toBeVisible();

  // 名称消息也必须分别更新两位玩家，避免覆盖同一个席位。
  await page.evaluate(async () => {
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: names } = await import("/src/service/duel/sibylName.ts");
    names(getUIContainer(), {
      name_0_tag: "",
      name_0_c: "",
      name_1_tag: "",
      name_1_c: "",
      name_0: "Replay first",
      name_1: "Replay second",
    });
  });
  await expect(bottom.getByText("Replay first", { exact: true })).toBeVisible();
  await expect(top.getByText("Replay second", { exact: true })).toBeVisible();

  // 第二个席位的参战玩家仍显示在下方。
  await page.evaluate(async () => {
    const { ygopro } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { default: typeChange } = await import(
      "/src/service/room/typeChange.ts"
    );
    typeChange(getUIContainer(), {
      msg: "stoc_type_change",
      stoc_type_change: {
        is_host: false,
        self_type: ygopro.StocTypeChange.SelfType.PLAYER2,
      },
    });
  });
  await expect(
    bottom.getByText("Replay second", { exact: true }),
  ).toBeVisible();
  await expect(top.getByText("Replay first", { exact: true })).toBeVisible();
});

test("translucent selection can move within the viewport and still submit after minimizing", async ({
  page,
}, info) => {
  await setup(page);
  await openSelection(page);
  const surface = page.locator(
    '[data-testid="duel-movable-selection"]:visible',
  );
  const handle = page.locator(
    '[data-testid="duel-selection-drag-handle"]:visible',
  );
  await expect(handle).toBeVisible();
  await expect(
    handle.locator('xpath=ancestor::*[@role="dialog"]'),
  ).not.toHaveClass(/zoom/);
  await handle.click({ trial: true });
  const initial = (await surface.boundingBox())!;
  const alpha = await surface
    .locator(".neos-modal-content")
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(alpha).toBe("rgba(10, 23, 44, 0.76)");
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + 20, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 160, grip.y + 90, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => (await surface.boundingBox())!.x - initial.x)
    .toBeGreaterThan(100);
  await expect
    .poll(async () => (await surface.boundingBox())!.y - initial.y)
    .toBeGreaterThan(50);
  expect(await page.evaluate(() => window.__selected)).toBeNull();
  await page.screenshot({ path: info.outputPath("movable-selection.png") });
  // 拖到窗口边缘仍能找回标题。
  await handle.focus();
  for (let i = 0; i < 60; i++) await handle.press("ArrowRight");
  const bounded = (await surface.boundingBox())!;
  expect(bounded.x + bounded.width).toBeLessThanOrEqual(
    page.viewportSize()!.width - 7,
  );
  await handle.dblclick();
  await expect
    .poll(async () => Math.abs((await surface.boundingBox())!.x - initial.x))
    .toBeLessThan(1);
  await surface.locator(".neos-modal-close").click();
  await expect(page.locator(".neos-modal-mask:visible")).toHaveCount(0);
  await surface.locator(".neos-modal-close").click();
  await expect(page.locator(".neos-modal-mask:visible")).toHaveCount(1);
  await page.getByTestId("duel-select-card-option").nth(1).click();
  await page.locator('[data-testid="duel-select-card-submit"]:visible').click();
  await expect.poll(() => page.evaluate(() => window.__selected)).toEqual([1]);
  await openSelection(page);
  await expect
    .poll(async () => Math.abs((await surface.boundingBox())!.x - initial.x))
    .toBeLessThan(1);
  await page.setViewportSize({ width: 844, height: 390 });
  await handle.focus();
  await handle.press("ArrowDown");
  const small = (await handle.boundingBox())!;
  expect(small.y).toBeGreaterThanOrEqual(0);
  expect(small.y + small.height).toBeLessThanOrEqual(390);
});

test("effect confirmation is translucent and movable with quoted card names", async ({
  page,
}, info) => {
  await setup(page);
  for (const description of [0, 221, 222]) {
    if (description === 222)
      await page.setViewportSize({ width: 3072, height: 1728 });
    await page.evaluate(async (description) => {
      const { default: selectEffectYn } = await import(
        "/src/service/duel/selectEffectYn.ts"
      );
      const { ygopro } = await import("/src/api/index.ts");
      const { matStore } = await import("/src/stores/index.ts");
      localStorage.setItem("!system_1004", "怪兽区");
      localStorage.setItem("!system_200", "是否在[%ls]发动[%ls]的诱发类效果?");
      localStorage.setItem("!system_221", "是否在[%ls]发动[%ls]的效果?");
      localStorage.setItem("!system_222", "是否发动[%ls]的效果?");
      matStore.hint.esHint = "怪兽特殊召唤成功";
      void selectEffectYn({
        player: 0,
        code: 1000001,
        effect_description: description,
        location: new ygopro.CardLocation({
          controller: 0,
          zone: 4,
          sequence: 0,
        }),
      });
    }, description);
    const surface = page.locator(
      '[data-testid="duel-movable-selection"]:visible',
    );
    const handle = page.locator(
      '[data-testid="duel-selection-drag-handle"]:visible',
    );
    await expect(handle).toContainText("『圣月之魔导士 恩底弥翁』");
    if (description !== 222) {
      await expect(handle).toContainText("在怪兽区");
      await expect(handle).not.toContainText("『怪兽区』");
    }
    await expect(surface.locator(".neos-modal-content")).toHaveCSS(
      "background-color",
      "rgba(10, 23, 44, 0.76)",
    );
    await expect(
      handle.locator('xpath=ancestor::*[@role="dialog"]'),
    ).not.toHaveClass(/zoom/);
    await handle.click({ trial: true });
    await handle.focus();
    const before = (await surface.boundingBox())!;
    await handle.press("ArrowRight");
    await expect
      .poll(async () => (await surface.boundingBox())!.x - before.x)
      .toBeCloseTo(16, 0);
    if (description === 0)
      await page.screenshot({
        path: info.outputPath("effect-confirmation.png"),
      });
    const titleBeforeClose = await handle.textContent();
    await handle.evaluate((node) => {
      window.__effectClosingTitles = [node.textContent];
      window.__effectCloseObserver = new MutationObserver(() => {
        // 记录退出动画期间的标题，捕获普通可见性断言容易漏掉的闪烁。
        if (node.getClientRects().length)
          window.__effectClosingTitles.push(node.textContent);
      });
      window.__effectCloseObserver.observe(node, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    const button = description === 221 ? "duel-yesno-no" : "duel-yesno-yes";
    await page.getByTestId(button).click();
    await expect(page.getByTestId("duel-yesno-modal")).not.toBeVisible();
    const closingTitles = await page.evaluate(() => {
      window.__effectCloseObserver.disconnect();
      return window.__effectClosingTitles;
    });
    expect(closingTitles).toEqual(closingTitles.map(() => titleBeforeClose));
    const sent = await page.evaluate(() => window.__sent.at(-1));
    expect(sent.slice(-4)).toEqual([description === 221 ? 0 : 1, 0, 0, 0]);
  }
});

test("all remaining effect dialogs are translucent, movable and keep their responses", async ({
  page,
}, info) => {
  await setup(page);
  for (const kind of ["option", "announce", "counter", "sort", "position"]) {
    await page.evaluate(async (kind) => {
      const dialogs = await import("/src/ui/Duel/Message/index.ts");
      const { fetchCard, ygopro } = await import("/src/api/index.ts");
      const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
      resetDuelDialogs();
      window.__sent = [];
      switch (kind) {
        case "option":
          void dialogs.displayOptionModal(
            "请选择要发动的效果",
            [
              { info: "抽一张卡", response: 0 },
              { info: "恢复生命值", response: 1 },
            ],
            1,
          );
          break;
        case "announce":
          void dialogs.displayAnnounceModal([1]);
          break;
        case "counter":
          void dialogs.displayCheckCounterModal({
            min: 1,
            counterType: 1,
            options: [{ code: 1000001, max: 1 }],
          });
          break;
        case "sort":
          void dialogs.displaySortCardModal([
            { meta: fetchCard(1000001), response: 0 },
            { meta: fetchCard(89631139), response: 1 },
          ]);
          break;
        case "position":
          void dialogs.displayPositionModal(
            [
              ygopro.CardPosition.FACEUP_ATTACK,
              ygopro.CardPosition.FACEUP_DEFENSE,
            ],
            1000001,
          );
          break;
      }
    }, kind);
    const surface = page.locator(
      '[data-testid="duel-movable-selection"]:visible',
    );
    const handle = page.locator(
      '[data-testid="duel-selection-drag-handle"]:visible',
    );
    await expect(handle).toBeVisible();
    await expect(
      handle.locator('xpath=ancestor::*[@role="dialog"]'),
    ).not.toHaveClass(/zoom/);
    await expect(surface.locator(".neos-modal-content")).toHaveCSS(
      "background-color",
      "rgba(10, 23, 44, 0.76)",
    );
    // Wait for the entrance scale to settle before measuring horizontal movement.
    await handle.click({ trial: true });
    await handle.focus();
    const before = (await surface.boundingBox())!;
    await handle.press("ArrowRight");
    await expect
      .poll(async () => (await surface.boundingBox())!.x - before.x)
      .toBeGreaterThan(10);
    switch (kind) {
      case "option":
        await page.getByTestId("duel-option-item").nth(1).click();
        await page.screenshot({ path: info.outputPath("effect-options.png") });
        await page.getByTestId("duel-option-submit").click();
        break;
      case "announce":
        await page.getByTestId("duel-announce-search").fill("圣月");
        await page.getByTestId("duel-announce-search-submit").click();
        await expect(
          surface.getByText("『圣月之魔导士 恩底弥翁』").first(),
        ).toBeVisible();
        await surface
          .getByTestId("duel-announce-card-option")
          .first()
          .getByRole("checkbox")
          .check();
        await page.getByTestId("duel-announce-submit").click();
        break;
      case "counter":
        await surface.getByRole("spinbutton").fill("1");
        await surface
          .getByRole("button", { name: "finish", exact: true })
          .click();
        break;
      case "sort":
        const sortCards = surface.getByTestId("duel-sort-card-option");
        await sortCards.last().focus();
        await sortCards.last().press("Space");
        await sortCards.first().click();
        await surface.getByTestId("duel-sort-card-submit").click();
        break;
      case "position":
        await page.getByTestId("duel-position-option").last().click();
        break;
    }
    await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
    if (kind === "option")
      expect(await page.evaluate(() => window.__sent[0].slice(-4))).toEqual([
        1, 0, 0, 0,
      ]);
    if (kind === "sort")
      expect(await page.evaluate(() => window.__sent[0].slice(3))).toEqual([
        1, 0,
      ]);
    await expect(surface).toHaveCount(0);
  }
});

test("card-name formatting covers effect descriptions and hints without nesting quotes", async ({
  page,
}) => {
  await setup(page);
  const result = await page.evaluate(async () => {
    const { formatCardName } = await import("/src/api/cardText.ts");
    const { getCardStr } = await import("/src/api/cards.ts");
    const { fetchEsHintMeta } = await import("/src/service/duel/util.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    const { fetchSelectHintMeta, matStore } = await import(
      "/src/stores/index.ts"
    );
    const name = "圣月之魔导士 恩底弥翁";
    const meta = {
      id: 1000001,
      data: {},
      text: {
        name,
        str1: `是否发动${name}的效果？`,
        str2: `选择『${name}』作为对象`,
      },
    };
    await fetchEsHintMeta({
      context: getUIContainer().context,
      originMsg: "[?]的效果处理",
      cardID: 1000001,
    });
    const preHint = matStore.hint.esHint;
    localStorage.setItem("!system_569", "请选择[%ls]的放置位置");
    fetchSelectHintMeta(matStore, { selectHintData: 1000001 });
    return {
      effect: getCardStr(meta, 0),
      alreadyQuoted: getCardStr(meta, 1),
      preHint,
      placeHint: matStore.hint.msg,
      existing: formatCardName(`「${name}」与『${name}』`, name),
      literal: formatCardName("A+B$&的效果", "A+B$&"),
      generic: formatCardName("抽一张卡", name),
      placeholder: formatCardName("『[%ls]』的效果", "青眼白龙", "[%ls]"),
      multiple: formatCardName("[?]选择[?]", "青眼白龙", "[?]"),
    };
  });
  expect(result).toEqual({
    effect: "是否发动『圣月之魔导士 恩底弥翁』的效果？",
    alreadyQuoted: "选择『圣月之魔导士 恩底弥翁』作为对象",
    preHint: "『圣月之魔导士 恩底弥翁』的效果处理",
    placeHint: "请选择『圣月之魔导士 恩底弥翁』的放置位置",
    existing: "『圣月之魔导士 恩底弥翁』与『圣月之魔导士 恩底弥翁』",
    literal: "『A+B$&』的效果",
    generic: "抽一张卡",
    placeholder: "『青眼白龙』的效果",
    multiple: "『青眼白龙』选择[?]",
  });
});

test("a touch swipe reads a long question without moving the window", async ({page, context}) => {
  await page.setViewportSize({width: 390, height: 844});
  await setup(page);
  await page.evaluate(async () => {
    const { displayYesNoModal } = await import("/src/ui/Duel/Message/YesNoModal/index.tsx");
    void displayYesNoModal("请核对以下效果条件。".repeat(100) + "是否发动？");
  });
  const prompt = page.getByTestId("duel-selection-prompt");
  const surface = page.getByTestId("duel-movable-selection");
  // Raw CDP gestures need stable coordinates once the entrance clip has cleared.
  await prompt.click({ trial: true });
  const start = (await surface.boundingBox())!;
  const box = (await prompt.boundingBox())!;
  const touch = await context.newCDPSession(page);
  const dispatch = (type: "touchStart"|"touchMove"|"touchEnd", x: number, y: number) =>
    touch.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x,y}]});
  const swipe = async (x:number, y:number, dy:number) => {
    await dispatch("touchStart", x, y);
    for (let step=1; step<=6; step++) await dispatch("touchMove", x, y + dy*step/6);
    await dispatch("touchEnd", x, y + dy);
  };
  await swipe(box.x + box.width/2, box.y + box.height - 10, 20 - box.height);
  await expect.poll(() => prompt.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect((await surface.boundingBox())!.y).toBeCloseTo(start.y, 0);
  const grip = (await surface.locator("[data-drag-grip]").boundingBox())!;
  await swipe(grip.x+grip.width/2, grip.y+grip.height/2, 34);
  await expect.poll(async () => (await surface.boundingBox())!.y).toBeGreaterThan(start.y+20);
  await page.getByTestId("duel-yesno-yes").click();
  await expect(surface).toBeHidden();
});

for (const [width, height, animated] of [
  [1440, 900, true],
  [390, 844, true],
  [390, 844, false],
] as const) {
  test(`duel prompt opens without flashing at ${width}px with animations ${
    animated ? "on" : "off"
  }`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await setup(page);
    if (!animated) {
      await page.evaluate(async () => {
        const { settingStore } = await import(
          "/src/stores/settingStore/index.ts"
        );
        settingStore.animation.enabled = false;
      });
      await expect(page.locator("html")).toHaveAttribute(
        "data-neos-animation",
        "disabled",
      );
    }

    for (let opening = 1; opening <= 2; opening++) {
      const opacity = await page.evaluate(async () => {
        const { displayYesNoModal } = await import(
          "/src/ui/Duel/Message/YesNoModal/index.tsx"
        );
        void displayYesNoModal("确认发动效果？");
        const frames: number[] = [];
        const start = performance.now();
        do {
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
          const dialog = document
            .querySelector('[data-testid="duel-yesno-yes"]')
            ?.closest('[role="dialog"]');
          if (dialog?.getClientRects().length)
            frames.push(Number(getComputedStyle(dialog).opacity));
        } while (performance.now() - start < 500);
        return frames;
      });
      expect(opacity.length).toBeGreaterThan(1);
      expect(opacity.at(-1)).toBe(1);
      expect(opacity).toEqual([...opacity].sort((a, b) => a - b));
      if (animated) {
        expect(opacity).toContain(0);
        expect(opacity.some((value) => value > 0 && value < 1)).toBe(true);
      } else {
        // The dialog may prepare a transparent frame even with motion disabled.
        expect(opacity.filter((value) => value !== 0 && value !== 1)).toEqual(
          [],
        );
      }
      await page.getByTestId("duel-yesno-yes").click();
      await expect(page.getByTestId("duel-yesno-yes")).toBeHidden();
      expect(await page.evaluate(() => window.__sent.length)).toBe(opening);
    }
  });
}

async function standaloneDuel(page: Page) {
  await setup(page);
  await connectFakeSession(page);
  const start = new YGOProMsgStart().fromPartial({
    playerType: 0,
    startLp0: 8000,
    startLp1: 8000,
    player0: { deckCount: 10, extraCount: 0 },
    player1: { deckCount: 10, extraCount: 0 },
  });
  const packet = new YGOProStocGameMsg()
    .fromPartial({ msg: start })
    .toFullPayload();
  await page.evaluate(
    async (bytes) => {
      Object.defineProperty(navigator, "standalone", { value: true });
      const { roomStore } = await import("/src/stores/index.ts");
      const { sendUpdateDeck } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      roomStore.selfType = 1;
      roomStore.players = ["Test", "Other"].map((name) => ({ name, state: 0 }));
      sendUpdateDeck(getUIContainer().conn, {
        main: [1000001],
        side: [],
        extra: [],
      });
      window.__sent = [];
      window.__socket.onmessage(
        new MessageEvent("message", { data: Uint8Array.from(bytes).buffer }),
      );
      window.__hidden = (value: boolean) => {
        Object.defineProperty(document, "hidden", {
          configurable: true,
          value,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      };
    },
    [...packet],
  );
  await expect(page.getByTestId("duel-player-life").first()).toHaveAttribute(
    "data-life",
    "8000",
  );
  return packet;
}

for (const failure of ["timeout", "wrong seat"]) {
  test(`foreground resume requires a click and returns to the lobby after ${failure}`, async ({
    page,
    context,
  }) => {
    await standaloneDuel(page);
    await page.clock.install();
    const banner = page.getByTestId("connection-status");
    const resume = banner.getByRole("button", { name: "恢复原对局" });
    await context.setOffline(true);
    await page.evaluate(() => {
      window.__old = window.__socket;
      window.__socket.onerror(new Event("error"));
    });
    await expect(page.getByTestId("session-unavailable")).toBeVisible();
    await expect(resume).toBeHidden();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(resume).toBeVisible();
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await resume.click();
    await expect(banner).toHaveAttribute("data-phase", "resuming");
    await page.evaluate(() => {
      window.__old.onerror(new Event("error"));
      window.dispatchEvent(new Event("online"));
    });
    await expect(banner).toHaveAttribute("data-phase", "resuming");
    if (failure === "timeout") await page.clock.fastForward(20_001);
    else {
      await page.evaluate(
        (bytes) => {
          window.__socket.onmessage(
            new MessageEvent("message", {
              data: Uint8Array.from(bytes).buffer,
            }),
          );
        },
        [
          ...new YGOProStocTypeChange()
            .fromPartial({ type: 1 })
            .toFullPayload(),
        ],
      );
    }
    await expect(banner).toContainText("无法恢复原对局");
    await expect(resume).toBeHidden();
    await expect(page.getByTestId("session-unavailable")).toBeVisible();
    expect(
      await page.evaluate(() => window.__sent.map((bytes) => bytes[2])),
    ).toEqual([16, 18]);
    await banner.getByRole("button", { name: "返回大厅" }).click();
    await expect(page).toHaveURL(/\/match/);
    await expect(banner).toBeHidden();
  });
}

for (const event of ["close", "error"]) {
  test(`standalone suspension drains a buffered WIN after ${event} without starting another socket`, async ({
    page,
  }) => {
    await standaloneDuel(page);
    await page.evaluate(async (event) => {
      const { sendChat } = await import("/src/api/index.ts");
      const { getUIContainer } = await import("/src/container/compat.ts");
      window.__hidden(true);
      window.__socket.onmessage(
        new MessageEvent("message", {
          data: new Uint8Array([5, 0, 24, 0, 0, 120, 0, 4, 0, 1, 5, 0, 0])
            .buffer,
        }),
      );
      window.__socket.readyState = 3;
      if (event === "error") window.__socket.onerror(new Event("error"));
      window.__socket.onclose(new Event("close"));
      // A failed send on the closed transport must still let WIN reach the UI.
      sendChat(getUIContainer().conn, "gg");
      window.__hidden(false);
    }, event);
    await expect(page.getByTestId("duel-end-modal")).toBeVisible();
    await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
  });
}

test("standalone suspension waits for the network and cancellation invalidates both transports", async ({
  page,
  context,
}) => {
  await standaloneDuel(page);
  await page.evaluate(() => {
    window.__hidden(true);
    window.__hidden(false);
  });
  const banner = page.getByTestId("connection-status");
  await expect(banner).toHaveAttribute("data-phase", "connected");
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await page.evaluate(async () => {
    // A surrender request can be refused. The server is still playing.
    const { sendSurrender } = await import("/src/api/index.ts");
    const { getUIContainer } = await import("/src/container/compat.ts");
    sendSurrender(getUIContainer().conn);
    window.__socket.onmessage(
      new MessageEvent("message", {
        data: new Uint8Array([3, 0, 1, 40, 1]).buffer,
      }),
    );
    window.__sent = [];
    window.__hidden(true);
  });
  await context.setOffline(true);
  await page.evaluate(() => {
    window.__old = window.__socket;
    window.__socket.onerror(new Event("error"));
    window.__hidden(false);
  });
  await expect(page.getByTestId("session-unavailable")).toBeVisible();
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await context.setOffline(false);
  await expect(banner).toHaveAttribute("data-phase", "resuming");
  await page.evaluate(() => {
    window.__old.onerror(new Event("error"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await expect(banner).toHaveAttribute("data-phase", "resuming");
  expect(
    await page.evaluate(() => window.__sent.map((bytes) => bytes[2])),
  ).toEqual([16, 18]);
  await banner.getByRole("button").click();
  await expect(page).toHaveURL(/\/match/);
  await page.evaluate(() => {
    window.__socket.onmessage(
      new MessageEvent("message", { data: new Uint8Array([1, 0, 21]).buffer }),
    );
    window.__socket.onerror(new Event("error"));
    window.dispatchEvent(new Event("online"));
  });
  await expect(banner).toBeHidden();
  expect(await page.evaluate(() => window.__socket.readyState)).toBe(3);
});

test("standalone suspension keeps recovery armed when the socket stays open during a long offline return", async ({
  page,
  context,
}) => {
  await standaloneDuel(page);
  await page.clock.install();
  await page.evaluate(() => window.__hidden(true));
  await context.setOffline(true);
  await page.evaluate(() => window.__hidden(false));
  await page.clock.fastForward(30_000);
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await context.setOffline(false);
  await page.evaluate(() => window.__socket.onerror(new Event("error")));
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "resuming",
  );
  expect(
    await page.evaluate(() => window.__sent.map((bytes) => bytes[2])),
  ).toEqual([16, 18]);
});

for (const restoredTurn of [2, 3]) {
  test(`standalone suspension dispatches a queued turn once when resuming on turn ${restoredTurn}`, async ({
    page,
  }) => {
    const start = await standaloneDuel(page);
    await page.getByRole("button", { name: "聊天室", exact: true }).click();
    const chat = page.locator(".duel-chat textarea");
    await chat.fill("draft");
    await page.evaluate(async () => {
      const { chatStore } = await import("/src/stores/index.ts");
      chatStore.sender = 0;
      chatStore.message = "before disconnect";
    });
    const previous = page.locator(".duel-chat").getByText("before disconnect");
    await expect(previous).toBeVisible();
    const turn = (player: number) =>
      new YGOProStocGameMsg()
        .fromPartial({ msg: new YGOProMsgNewTurn().fromPartial({ player }) })
        .toFullPayload();
    await page.evaluate(
      (turn) => {
        window.__socket.onmessage(
          new MessageEvent("message", { data: Uint8Array.from(turn).buffer }),
        );
      },
      [...turn(0)],
    );
    await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
    await page.evaluate(
      (turn) => {
        // Close in the same task, after recording but before the dispatch queue runs.
        window.__hidden(true);
        window.__socket.onmessage(
          new MessageEvent("message", { data: Uint8Array.from(turn).buffer }),
        );
        window.__socket.onerror(new Event("error"));
        window.__hidden(false);
      },
      [
        ...turn(1),
        ...new YGOProStocChat()
          .fromPartial({ player_type: 0, msg: "buffered one" })
          .toFullPayload(),
        ...new YGOProStocChat()
          .fromPartial({ player_type: 0, msg: "buffered two" })
          .toFullPayload(),
      ],
    );
    await expect(page.getByTestId("connection-status")).toHaveAttribute(
      "data-phase",
      "resuming",
    );
    await chat.press("Enter");
    await expect(chat).toHaveValue("draft");
    expect(
      await page.evaluate(() => window.__sent.map((bytes) => bytes[2])),
    ).toEqual([16, 18]);
    const player = {
      lp: 8000,
      mzone: Array(7).fill({ occupied: 0 }),
      szone: Array(8).fill({ occupied: 0 }),
      deckCount: 5,
      handCount: 5,
    };
    const field = new YGOProMsgReloadField().fromPartial({
      duelRule: 5,
      players: [player, player],
      chains: [],
    });
    const seats = ["Test", "Other"].flatMap((name, pos) => [
      ...new YGOProStocHsPlayerEnter()
        .fromPartial({ name, pos })
        .toFullPayload(),
    ]);
    await page.evaluate(
      (bytes) => {
        window.__socket.onmessage(
          new MessageEvent("message", { data: Uint8Array.from(bytes).buffer }),
        );
      },
      [
        ...new YGOProStocTypeChange().fromPartial({ type: 0 }).toFullPayload(),
        ...seats,
        ...new YGOProStocChat()
          .fromPartial({ player_type: 1, msg: "buffered during handshake" })
          .toFullPayload(),
        ...start,
        ...turn(0),
        ...(restoredTurn === 2 ? turn(1) : []),
        ...new YGOProStocGameMsg()
          .fromPartial({
            msg: new YGOProMsgNewPhase().fromPartial({ phase: 4 }),
          })
          .toFullPayload(),
        ...new YGOProStocGameMsg().fromPartial({ msg: field }).toFullPayload(),
      ],
    );
    await expect(page.getByTestId("connection-status")).toBeHidden();
    await expect(page.getByTestId("duel-phase-turn")).toHaveText(
      `TURN ${restoredTurn}`,
    );
    expect(
      await page.evaluate(async () => {
        const { replayStore } = await import("/src/stores/index.ts");
        const { parseYrp3dRecords } = await import(
          "/src/api/ocgcore/replay.ts"
        );
        return parseYrp3dRecords(replayStore.encode()[0]).map((r) => r.func);
      }),
    ).toEqual([4, ...Array(restoredTurn).fill(40), 41, 162]);
    await expect(chat).toHaveValue("draft");
    await expect(previous).toBeVisible();
    await expect(page.locator(".duel-chat").getByText(/^buffered /)).toHaveText(
      ["buffered one", "buffered two", "buffered during handshake"],
      { timeout: 2500 },
    );
    await expect(
      page
        .locator(".neos-notification-notice")
        .filter({ hasText: "before disconnect" }),
    ).toHaveCount(0);
    await chat.press("Enter");
    expect(await page.evaluate(() => window.__sent.at(-1)[2])).toBe(22);
  });
}

test("standalone suspension in the previous game cannot arm an ordinary disconnect after the next start", async ({
  page,
}) => {
  const start = await standaloneDuel(page);
  await page.evaluate(
    (bytes) => {
      window.__hidden(true);
      window.__hidden(false);
      // In match mode a real MSG_START arrives on the same socket after siding.
      window.__socket.onmessage(
        new MessageEvent("message", { data: Uint8Array.from(bytes).buffer }),
      );
      window.__socket.onerror(new Event("error"));
    },
    [...start],
  );
  expect(await page.evaluate(() => window.__sent)).toEqual([]);
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "error",
  );
});

for (const kind of ["time limit", "reset time"]) {
  test(`server close leaves queued ${kind} inactive after a failed foreground send`, async ({
    page,
  }) => {
    await standaloneDuel(page);
    const clock =
      kind === "time limit"
        ? new YGOProStocTimeLimit().fromPartial({ player: 0, left_time: 120 })
        : new YGOProStocGameMsg().fromPartial({
            msg: new YGOProMsgResetTime().fromPartial({ player: 1, time: 120 }),
          });
    const chat = new YGOProStocChat().fromPartial({
      player_type: 0,
      msg: "queued before close",
    });
    await page.evaluate(
      async (bytes) => {
        const { sendChat } = await import("/src/api/index.ts");
        const { getUIContainer } = await import("/src/container/compat.ts");
        window.__socket.onmessage(
          new MessageEvent("message", { data: Uint8Array.from(bytes).buffer }),
        );
        window.__socket.readyState = 3;
        window.__socket.onclose(new Event("close"));
        sendChat(getUIContainer().conn, "too late");
      },
      [...clock.toFullPayload(), ...chat.toFullPayload()],
    );
    // The message after the clock proves the buffered frame reached the UI.
    await expect(page.getByText("queued before close").first()).toBeVisible();
    await expect(page.getByTestId("duel-player-timer")).toHaveCount(0);
    expect(
      await page.evaluate(async () => {
        const { matStore } = await import("/src/stores/index.ts");
        return matStore.timeLimits.activePlayer;
      }),
    ).toBeNull();
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
  });
}

const stopButton = (page: Page) => page.getByTestId("agent-stop");
const active = (page: Page) => expect(stopButton(page)).toBeVisible();
const stopped = (page: Page) => expect(stopButton(page)).toHaveCount(0, {timeout: 6000});
const exposed = (page: Page) => page.evaluate(() => !!window.neosDuelAgent);
const observe = (page: Page) => page.evaluate(() => window.neosDuelAgent.observe());
const idle = (page: Page) => page.evaluate(() => window.__idle());

async function setupBridge(page: Page) {
  await setup(page, "practice");
  await page.evaluate(prepareMainPhase);
  await idle(page);
  expect(await exposed(page)).toBe(true);
}

function bridgeTest(name: string, run: (page: Page) => Promise<void>) {
  test("direct main phase bridge " + name, async ({ page }) => {
    await setupBridge(page);
    await run(page);
  });
}

async function attach(page: Page) {
  await page.evaluate(async () => {
    const api = window.neosDuelAgent.attach("play");
    const { requestId, revision, actions } = await api.waitForDecision();
    window.__late = () =>
      api.act({ requestId, revision, actionId: actions[0].id });
  });
}

bridgeTest("direct calls across evaluations", async (page) => {
  await expect(page.getByTestId("agent-grant")).toHaveCount(0);
  await stopped(page);
  const first = await observe(page);
  await active(page);
  expect(
    await page.evaluate(() => window.neosDuelAgent.attach("play")),
  ).toBeNull();
  expect(await page.evaluate(submit, first)).toBe("submitted");
  await page.evaluate((id) => {
    window.__decision = window.neosDuelAgent.waitForDecision(id);
  }, first.requestId);
  await idle(page);
  const next = await page.evaluate(() => window.__decision);
  expect(next.requestId).not.toBe(first.requestId);
  await page.evaluate(() => {
    window.__oldBridge = window.neosDuelAgent;
    window.neosDuelAgent.stop();
  });
  await stopped(page);
  expect(
    await page.evaluate(
      async (a) => [
        window.__oldBridge.observe(),
        window.__oldBridge.attach("play"),
        await window.neosDuelAgent.waitForDecision(a.requestId),
        window.neosDuelAgent.act(a),
        window.__sent.length,
      ],
      { requestId: first.requestId, revision: first.revision, actionId: first.actions[0].id },
    ),
  ).toEqual([null, null, null, "rejected", 1]);
  await stopped(page);
});

bridgeTest("live names, stats and Link cards", async (page) => {
  const [original, changed, renamed, special] = await page.evaluate(async () => {
    const { cardStore } = window.__stores;
    const { TYPE_MONSTER, TYPE_LINK } = await import("/src/common.ts");
    const { default: update } = await import("/src/service/duel/updateData.ts");
    const { MZONE } = window.__protocol.CardZone;
    const { IdleType } = window.__protocol.StocGameMessage.MsgSelectIdleCmd.IdleCmd;
    cardStore.inner = [TYPE_MONSTER, TYPE_MONSTER | TYPE_LINK].map((type, sequence) => ({
      ...window.__card(MZONE, sequence, 1000002),
      meta: { id: 1000002, data: { type, atk: 1000, def: 2, alias: 0 }, text: {name: "original"} },
    }));
    const prompt = (type) => window.__command(type, MZONE);
    await prompt(IdleType.ACTIVATE);
    const api = window.neosDuelAgent;
    const original = api.observe();
    const apply = (values) => update(window.__duel, {
      player: 0, zone: MZONE, actions: [{location: {sequence: 0}, ...values}],
    });
    await apply({attack: 2400, defense: 1900});
    const changed = api.observe();
    await apply({alias: 1000001});
    const renamed = api.observe();
    await prompt(IdleType.SPSUMMON);
    return [original, changed, renamed, api.observe().actions[0].description];
  });
  expect(original.cards[1].attack).toBe(1000);
  expect(original.cards[1]).not.toHaveProperty("defense");
  expect(changed.cards[0]).toMatchObject({ attack: 2400, defense: 1900 });
  expect(changed.revision).toBeGreaterThan(original.revision);
  expect(renamed.cards[0].name).toBe("圣月之魔导士 恩底弥翁");
  expect(renamed.actions[0].description).toContain(renamed.cards[0].name);
  expect(renamed.revision).toBeGreaterThan(changed.revision);
  expect(special).toMatch(/^SP_SUMMON /);
});

bridgeTest("shuffle retires identical cards", async (page) => {
  const { before, after, moved } = await page.evaluate(async () => {
    const { cardStore } = window.__stores;
    const { settingStore } = await import("/src/stores/settingStore/index.ts");
    const { HAND, MZONE } = window.__protocol.CardZone;
    settingStore.animation.enabled = false;
    cardStore.inner = [1000001, 1000002, 1000001].map((code, i) =>
      window.__card(HAND, i, code),
    );
    const read = () => window.neosDuelAgent.observe().cards;
    const before = read();
    await window.__game("shuffle_hand_extra", {
      player: 0, zone: HAND, cards: [1000002, 1000001, 1000001],
    });
    const after = read();
    Object.assign(cardStore.inner[2].location, {
      zone: MZONE, position: window.__protocol.CardPosition.FACEUP_ATTACK,
    });
    return { before, after, moved: read() };
  });
  expect(after.map((card) => card.code)).toEqual([1000002, 1000001, 1000001]);
  const ids = before.map((card) => card.id);
  for (const card of after) expect(ids).not.toContain(card.id);
  expect(moved.find((card) => card.zone === "MZONE").id).toBe(after[2].id);
});

const submit = ({ requestId, revision, actions }: Decision) =>
  window.neosDuelAgent.act({ requestId, revision, actionId: actions[0].id });

bridgeTest("old waits cannot follow a new session", async (page) => {
  const first = await observe(page);
  expect(await page.evaluate(submit, first)).toBe("submitted");
  await page.keyboard.press("Escape");
  await stopped(page);
  await idle(page);
  const second = await observe(page);
  expect(second.requestId).not.toBe(first.requestId);
  const after = (id: number) => window.neosDuelAgent.waitForDecision(id);
  expect(await page.evaluate(after, first.requestId)).toBeNull();
  expect(await page.evaluate(submit, first)).toBe("rejected");
  expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  await active(page);
  expect(await page.evaluate(submit, second)).toBe("submitted");
  await idle(page);
  const next = await page.evaluate(after, second.requestId);
  expect(next.requestId).not.toBe(second.requestId);
  await page.evaluate(() => window.neosDuelAgent.stop());
});

bridgeTest("exclusive access and stale prompts", async (page) => {
  const first = await page.evaluate(() =>
    window.neosDuelAgent.waitForDecision(),
  );
  await idle(page);
  const current = await observe(page);
  expect(first.requestId).not.toBe(current.requestId);
  expect(await page.evaluate(submit, first)).toBe("rejected");
  expect(await observe(page)).toEqual(current);
  await page.evaluate(() => window.neosDuelAgent.stop());
  await attach(page);
  expect(
    await page.evaluate(async () => [
      window.neosDuelAgent.observe(),
      await window.neosDuelAgent.waitForDecision(),
      window.__sent.length,
    ]),
  ).toEqual([null, null, 0]);
  await stopButton(page).click();
});

bridgeTest("exclude mobile and non-Chrome", async (page) => {
  for (const userAgent of ["Chrome/150 Mobile", "Mozilla/5.0 Safari/605"]) {
    await page.evaluate(value => {
      Object.defineProperty(navigator, "userAgent", { configurable: true, value });
    }, userAgent);
    await idle(page);
    expect(await exposed(page)).toBe(false);
  }
});

bridgeTest("reject ineligible or busy players", async (page) => {
  for (const reason of ["replay", "observer", "room"]) {
    await page.evaluate(async (reason) => {
      const { replayStore, roomStore, matStore } = window.__stores;
      replayStore.isReplay = reason === "replay";
      matStore.selfType = reason === "observer" ? 3 : 1;
      roomStore.mode = reason === "room" ? 1 : 0;
      await window.__idle();
    }, reason);
    expect(await exposed(page)).toBe(false);
  }
  const duplicate = await page.evaluate(async () => {
    const { roomStore } = window.__stores;
    roomStore.mode = 0;
    roomStore.players.push({ name: "other", isMe: true, state: 1 });
    await window.__idle();
    const duplicate = !!window.neosDuelAgent;
    roomStore.players.pop();
    await window.__idle();
    return duplicate;
  });
  expect(duplicate).toBe(false);
  await attach(page);
  expect(
    await page.evaluate(() => window.neosDuelAgent.attach("play")),
  ).toBeNull();
});

bridgeTest("freeze identity before attachment", async (page) => {
  for (const change of ["player", "seat", "perspective"]) {
    await page.evaluate(async (change) => {
      const { roomStore, matStore } = window.__stores;
      if (change === "player")
        roomStore.players[0] = { ...roomStore.players[0], name: "replacement" };
      else {
        const store = change === "seat" ? roomStore : matStore;
        store.selfType = 2;
        store.selfType = 1;
      }
      window.neosDuelAgent?.attach("play");
    }, change);
    expect(await exposed(page)).toBe(false);
    await idle(page);
    expect(await exposed(page)).toBe(true);
  }
  await attach(page);
});

bridgeTest("Stop and Escape cancel queued access", async (page) => {
  await page.evaluate(() => {
    for (const name of ["neosAgent", "neosDuelAgent"]) {
      const captured = window.neosDuelAgent;
      window[name].stop();
      if (captured.attach("play")) throw Error("stale bridge");
    }
    window.__oldBridge = window.neosDuelAgent;
  });
  await page.keyboard.press("Escape");
  expect(
    await page.evaluate(() => [
      window.__oldBridge === window.neosDuelAgent,
      window.__oldBridge.attach("play"),
      window.__oldBridge.observe(),
      window.__sent.length,
    ]),
  ).toEqual([false, null, null, 0]);
  await stopped(page);
  await attach(page);
  await active(page);
});

bridgeTest("switching to a terminal keeps control", async (page) => {
  expect(
    await page.evaluate(() => !!window.neosDuelAgent?.attach("play")),
  ).toBe(true);
  for (const key of ["Meta+Tab", "Alt+Tab", "Control", "Shift"])
    await page.keyboard.press(key);
  await active(page);
  await page.keyboard.press("Escape");
  await stopped(page);
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
});

async function rejected(page: Page, sent = 0) {
  await stopped(page);
  const late = await page.evaluate(() => [window.__late(), window.__sent.length]);
  expect(late).toEqual(["rejected", sent]);
}

bridgeTest("late answers after takeover or reset", async (page) => {
  await attach(page);
  await stopButton(page).click();
  await rejected(page);
  await attach(page);
  await page.getByTestId("duel-phase-select").click();
  await rejected(page);
  await page.getByTestId("duel-phase-main1").click();
  await attach(page);
  await idle(page);
  expect(await page.evaluate(()=>window.__late())).toBe("rejected");
  await active(page);
  await page.evaluate(async () => {
    const { connectionStore } = await import(
      "/src/stores/connectionStore.ts"
    );
    connectionStore.set("resuming");
    connectionStore.generation++;
    connectionStore.set("connected");
  });
  await rejected(page);
  expect(await exposed(page)).toBe(false);
  await idle(page);
  await attach(page);
  await page.evaluate(() =>
    window.__game("select_battle_cmd", { player: 0, battle_cmds: [], enable_ep: true }),
  );
  expect(await page.evaluate(()=>window.__late())).toBe("rejected");
  await active(page);
});

bridgeTest("manual input retires pending choices", async (page) => {
  await page.getByTestId("duel-phase-select").click();
  await page.getByTestId("duel-phase-end").click();
  expect(await exposed(page)).toBe(false);
  expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  await page.evaluate(() => window.__place("SZONE", 1));
  expect(await exposed(page)).toBe(true);
  await page.locator('[data-place-selectable="true"]').first().click();
  expect(await exposed(page)).toBe(false);
  expect(await page.evaluate(() => window.__sent.length)).toBe(2);
});

function setClock(page: Page, limit: number, player = 0, seconds = limit) {
  return page.evaluate(([limit, player, seconds]) => {
    const { roomStore, matStore } = window.__stores;
    roomStore.timeLimit = limit;
    matStore.timeLimits.set(player, seconds);
  }, [limit, player, seconds]);
}

bridgeTest("read once with no running clock", async (page) => {
  for (const limit of [0, 180]) {
    await setClock(page, limit);
    const result = await page.evaluate(async () => {
      const api = window.neosDuelAgent.attach("observe");
      const decision = await api.waitForDecision();
      return [
        decision.seconds,
        api.observe(),
        await api.waitForDecision(),
        !!window.neosDuelAgent,
      ];
    });
    expect(result).toEqual([
      { self: limit || null, opponent: limit || null },
      null,
      null,
      true,
    ]);
  }
});

bridgeTest("the server clock alone does not revoke control", async (page) => {
  await attach(page);
  for(const player of [0,1]) {
    await setClock(page,120,player,1);
    await active(page);
  }
  await setClock(page,120,0,0);
  await active(page);
  await page.keyboard.press("Escape");
  await rejected(page);
});

bridgeTest("dialog ownership and clock updates", async (page) => {
  await attach(page);
  const receipt = await page.evaluate(async () => {
    const { beforeAgentMessage } = await import(
      "/src/service/duel/agent/bridge.ts"
    );
    const current = window.__duel;
    beforeAgentMessage({ ...current }, "win", 0);
    current.context.roomStore.timeLimit = 120;
    const clock = current.context.matStore.timeLimits;
    clock.set(0, 30);
    const result = window.__late();
    return [result, clock.activePlayer];
  });
  expect(receipt).toEqual(["submitted", null]);
  await active(page);
  // A server correction can restart a stopped clock.
  await setClock(page, 120, 0, 4);
  await active(page);
  await page.keyboard.press("Escape");
  await rejected(page, 1);
});

bridgeTest("cleanup errors never invite retries", async (page) => {
  await attach(page);
  const events = await page.evaluate(async () => {
    const { matStore } = window.__stores;
    const clear = matStore.clearPhaseCommands;
    matStore.clearPhaseCommands = () => {
      matStore.clearPhaseCommands = clear;
      throw new Error("interrupted cleanup");
    };
    return [window.__late(), window.__late(), window.__sent.length];
  });
  expect(events).toEqual(["submitted", "rejected", 1]);
  await stopped(page);
});

bridgeTest("roll back only the failed placement", async (page) => {
  const result = await page.evaluate(async () => {
    const { choosePlace } = await import("/src/service/duel/choosePlace.ts");
    const container = window.__duel;
    const { placeStore } = container.context;
    const places = await window.__place("MZONE", 2);
    const choose = (i: number) =>
      choosePlace(
        container,
        placeStore.of(container.context, places[i])?.interactivity,
      );
    const pick = (i) => [
      choose(i), window.__sent.length, placeStore.selectPlaceResponses.map(p => p.sequence),
    ];
    const first = pick(0);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    const failed = pick(1);
    Reflect.deleteProperty(navigator, "onLine");
    return [first, failed, pick(2)];
  });
  expect(result).toEqual([[true, 0, [0]], [false, 0, [0]], [true, 1, []]]);
});

for (const player of [0, 1]) {
  bridgeTest("hand disclosures for seat " + player, async (page) => {
    const { shown, hidden, returned } = await page.evaluate(async (player) => {
      const { cardStore, matStore } = window.__stores;
      const { default: confirm } = await import("/src/service/duel/confirmCards.ts");
      const { settingStore } = await import("/src/stores/settingStore/index.ts");
      settingStore.animation.enabled = false;
      window.__perspective(player);
      const { HAND, DECK } = window.__protocol.CardZone;
      const controller = 1 - player;
      const { default: draw } = await import("/src/service/duel/draw.ts");
      const { default: update } = await import("/src/service/duel/updateData.ts");
      cardStore.inner = [window.__card(HAND, 0, 0, controller), window.__card(DECK, 0, 98765432, controller)];
      const { replayPresentation } = await import("/src/infra/replayPresentation.ts");
      matStore.deckReserved = true;
      replayPresentation.seeking = true;
      await draw(window.__duel, {player: controller, cards: [0]});
      replayPresentation.seeking = false;
      await window.__idle(player);
      const api = window.neosDuelAgent;
      const reveal = () => confirm(window.__duel, {
        cards: [{ controller, location: HAND, sequence: 0, code: 1000001 }],
      });
      await reveal();
      const card = cardStore.inner[0];
      matStore.chainCards = [{ controller, cardUuid: card.uuid, solved: false }];
      const clear = (clear) => update(window.__duel, {
        player: controller, zone: HAND, actions: [{clear, code: 0, location: {sequence: 0}}],
      });
      await clear(true);
      const shown = api.observe();
      card.location.zone = DECK;
      card.location.zone = HAND;
      const returned = api.observe();
      await clear(false);
      if (api.observe().cards.length) throw Error("explicit hide ignored");
      await reveal();
      await window.__game("shuffle_hand_extra", { player: controller, zone: HAND, cards: [0, 0] });
      return {shown, hidden: api.observe(), returned};
    }, player);
    expect(shown.counts.opponent.hand).toBe(2);
    expect(shown.cards).toHaveLength(1);
    expect(shown.cards[0].code).toBe(1000001);
    expect(shown.chains[0].cardId).toBe(shown.cards[0].id);
    expect(returned.cards[0].id).not.toBe(shown.cards[0].id);
    expect(hidden.cards).toEqual([]);
    expect(JSON.stringify(buildAttachedRequest(hidden))).not.toMatch(/98765432|1000001/);
  });

  bridgeTest("public Xyz materials for seat " + player, async (page) => {
    const [visible, hidden, moved] = await page.evaluate(async (player) => {
      const { cardStore } = window.__stores;
      const { CardZone, CardPosition } = window.__protocol;
      window.__perspective(player);
      cardStore.inner = [33, 55, 0].map((code, i) => {
        const card = window.__card(CardZone.MZONE, 2, code, player);
        card.uuid += i;
        if (i) Object.assign(card.location, { is_overlay: true, overlay_sequence: i - 1 });
        return card;
      });
      await window.__idle(player);
      const read = () => window.neosDuelAgent.observe();
      const visible = read();
      const host = cardStore.inner[0].location;
      host.position = CardPosition.FACEDOWN_DEFENSE;
      const hidden = read();
      host.position = CardPosition.FACEUP_ATTACK;
      cardStore.inner.pop();
      for (const card of cardStore.inner) card.location.controller = 1-player;
      return [visible, hidden, read()];
    }, player);
    expect(buildAttachedRequest(visible).gameState.cards).toMatchObject([
      { side: "self", code: 33, materialCount: 2 },
      { side: "self", code: 55, sequence: 2, overlaySequence: 0 },
    ]);
    expect(hidden.cards).toHaveLength(1);
    expect(hidden.cards[0].id).toBeUndefined();
    expect(moved.cards[0].materialCount).toBe(1);
    expect(moved.cards[1].side).toBe("opponent");
    expect(moved.cards[1].id).not.toBe(visible.cards[1].id);
  });

  bridgeTest("grave restriction for seat " + player, async (page) => {
    const { visible, blocked, restored, late } = await page.evaluate(async (player) => {
      const { cardStore, matStore } = window.__stores;
      const { default: event } = await import("/src/service/duel/duelEvent.ts");
      const hint = (type) => event(window.__duel, {
        kind: "player-hint", player, type, value: 38723936,
      });
      window.__perspective(player);
      const card = window.__card(window.__protocol.CardZone.GRAVE, 0, 98765432, player);
      card.meta.text = { name: "secret name", desc: "secret text" };
      cardStore.inner = [card];
      matStore.chainCards = [{ controller: player, cardUuid: card.uuid, solved: false }];
      await window.__idle(player);
      const api = window.neosDuelAgent;
      const visible = api.observe();
      await hint(6);
      const blocked = api.observe();
      await hint(7);
      const restored = api.observe();
      const late = api.act({ ...visible, actionId: visible.actions[0].id });
      return { visible, blocked, restored, late };
    }, player);
    expect(visible.cards[0].code).toBe(98765432);
    expect(blocked.cards).toEqual([]);
    expect(blocked.chains[0].cardId).toBeUndefined();
    expect(JSON.stringify(buildAttachedRequest(blocked))).not.toMatch(/98765432|secret/);
    expect(blocked.revision).toBeGreaterThan(visible.revision);
    expect(restored.cards[0].id).not.toBe(visible.cards[0].id);
    expect(late).toBe("rejected");
  });
}

bridgeTest("redact all paths to the model", async (page) => {
  const state = await page.evaluate(async () => {
    const { cardStore, historyStore, matStore } = window.__stores;
    const { SZONE, HAND, DECK } = window.__protocol.CardZone;
    cardStore.inner = [SZONE, SZONE, HAND, DECK].map((zone, i) => {
      const card = window.__card(zone, 0, 98765432, i ? 1 : 0);
      card.uuid = "secret-" + i;
      card.location.position = window.__protocol.CardPosition.FACEDOWN_DEFENSE;
      card.meta.text = { name: "secret name", desc: "secret text" };
      return card;
    });
    matStore.chainCards = [
      { code: 98765432, controller: 1, cardUuid: "secret-1", solved: false },
    ];
    historyStore.historys = [
      { card: 98765432, opponent: true, operation: 9, text: "secret history" },
    ];
    await window.__command(6, SZONE, { effect_description: 98765432, response: 123456789 }, true);
    const api = window.neosDuelAgent.attach("play");
    const state = api.observe();
    api.stop();
    return state;
  });
  expect(state.counts.opponent).toMatchObject({ hand: 1, deck: 1 });
  expect(state.cards).toHaveLength(2);
  expect(state.actions[0].description).toBe(
    "ACTIVATE set card self SZONE[0]",
  );
  expect(
    JSON.stringify([state, buildAttachedRequest(state), state.actions]),
  ).not.toMatch(/secret|98765432|123456789|response|uuid|local|http/i);
});

// All prompts in a scenario must be answered on the original bridge.
async function fullGame(page: Page) {
  await page.evaluate(async () => {
    const { onDuelAction } = await import("/src/stores/duelAction.ts");
    const events = [];
    onDuelAction((event) => events.push(event));
    const api = window.neosDuelAgent;
    const initial = api.observe();
    const issued = new Set([initial.requestId]);
    const log = [];
    const next = async () => {
      const decision = await api.waitForDecision();
      if (
        !decision ||
        issued.has(decision.requestId) ||
        api !== window.neosDuelAgent
      )
        throw Error("Missing, repeated or replaced decision");
      issued.add(decision.requestId);
      return decision;
    };
    const ask = async (kind, data) => {
      void window.__game(kind, { player: 0, ...data });
      return next();
    };
    const act = (decision, prefix, sends = 1, model?: string) => {
      const { requestId, revision, actions } = decision;
      const action = actions.find((a) => a.description.startsWith(prefix));
      if (!action) throw Error(prefix + " missing: " + JSON.stringify(actions));
      const before = window.__sent.length;
      // An extra field from CDP must not override the actual initiator.
      const answer = {
        requestId,
        revision,
        actionId: action.id,
        initiator: "human",
        model,
      };
      if (api.act(answer) !== "submitted" || api.act(answer) !== "rejected")
        throw Error("Bad receipt for " + prefix);
      if (window.__sent.length !== before + sends)
        throw Error("Wrong number of packets for " + prefix);
      const [event, ...extra] = events.splice(0);
      if (
        event?.initiator !== "agent" ||
        event.kind !== decision.prompt ||
        event.stage !== (sends ? "submit" : "edit") ||
        extra.length
      )
        throw Error("Wrong attribution for " + prefix + ": " + JSON.stringify([event, ...extra]));
      log.push([decision.prompt, prefix]);
    };
    window.__play = { ask, act, next, api, log };
  });
}

bridgeTest("material candidates inherit the opposing host's visibility", async (page) => {
  await fullGame(page);
  const [hidden, visible] = await page.evaluate(async () => {
    const { cardStore } = window.__stores;
    const { CardZone, CardPosition } = window.__protocol;
    const { act, next, api } = window.__play;
    const host = window.__card(CardZone.MZONE, 2, 33, 1);
    const material = window.__card(CardZone.MZONE, 2, 98765432, 1);
    material.uuid = "opposing-material";
    Object.assign(material.location, { is_overlay: true, overlay_sequence: 0 });
    cardStore.inner = [host, material];
    const read = async (position) => {
      cardStore.inner[0].location.position = position;
      const answered = window.__game("select_card", {
        player: 0,
        cancelable: true, min: 1, max: 1,
        cards: [{ code: material.code, location: material.location, response: 0 }],
      });
      await next();
      const prompt = api.observe();
      act(prompt, "CANCEL");
      await answered;
      return prompt;
    };
    return [
      await read(CardPosition.FACEDOWN_DEFENSE),
      await read(CardPosition.FACEUP_ATTACK),
    ];
  });
  expect(JSON.stringify(hidden)).not.toContain("98765432");
  expect(hidden.actions[0].description).toContain("unknown card");
  expect(visible.actions[0].description).toContain("98765432");
});

bridgeTest(
  "battle, targeting, opponent chains and later turns keep control",
  async (page) => {
    await fullGame(page);
    const result = await page.evaluate(async () => {
      const { ask, act, api, log } = window.__play;
      const { matStore, cardStore, ChainSetting } = window.__stores;
      const { CardZone, StocGameMessage: G } = window.__protocol;
      const { BattleType } = G.MsgSelectBattleCmd.BattleCmd;
      const { MZONE, SZONE } = CardZone;
      const code = 1000001;
      const attacker = window.__card(MZONE, 0, code);
      const target = window.__card(MZONE, 1, code, 1);
      const trap = window.__card(SZONE, 0, code);
      cardStore.inner = [attacker, target, trap];
      const card = (c, response) => ({ location: c.location, code, response });
      const battle = {
        enable_m2: true,
        enable_ep: true,
        battle_cmds: [
          {
            battle_type: BattleType.ATTACK,
            battle_datas: [
              {
                card_info: { controller: 0, location: MZONE, sequence: 0 },
                response: 1,
                direct_attackable: true,
              },
            ],
          },
        ],
      };
      const step = await ask("select_battle_cmd", battle);
      act(step, "ATTACK");
      const select = await ask("select_card", {
        min: 1,
        max: 1,
        cancelable: true,
        cards: [card(target, 2)],
      });
      act(select, "PICK #1");
      const main2 = await ask("select_battle_cmd", battle);
      act(main2, "PHASE main2");
      const next = api.waitForDecision(main2.requestId);
      await window.__game("new_turn", { player: 1 });
      matStore.chainSetting = ChainSetting.CHAIN_IGNORE;
      const chain = { player: 0, special_count: 0, chains: [card(trap, 5)] };
      void window.__game("select_chain", chain);
      const optional = await next;
      act(optional, "PASS chain");
      chain.chains[0].forced = true;
      const forced = await ask("select_chain", chain);
      act(forced, "CHAIN");
      await window.__game("new_turn", { player: 0 });
      act(
        await ask("select_idle_cmd", { idle_cmds: [], enable_ep: true }),
        "PHASE end",
      );
      const waiting = api.waitForDecision();
      void window.__game("win", { win_player: 0, reason: 1 });
      return {
        actor: optional.actor,
        forced: forced.actions.length,
        attack: step.actions[0].description,
        log,
        end: await waiting,
        result: window.neosAgent.status().result,
      };
    });
    expect(result).toMatchObject({
      actor: "opponent",
      forced: 1,
      attack: expect.stringContaining("direct attack available"),
      end: null,
      result: "win",
      log: [
        ["battle", "ATTACK"],
        ["card", "PICK #1"],
        ["battle", "PHASE main2"],
        ["chain", "PASS chain"],
        ["chain", "CHAIN"],
        ["idle", "PHASE end"],
      ],
    });
    await stopped(page);
  },
);

bridgeTest(
  "materials, tributes, toggles and multi-slot placement",
  async (page) => {
    await fullGame(page);
    const result = await page.evaluate(async () => {
      const { ask, act, next, api, log } = window.__play;
      const { cardStore } = window.__stores;
      const { MZONE } = window.__protocol.CardZone;
      const code = 1000001;
      cardStore.inner = [0, 1, 2].map((i) => window.__card(MZONE, i, code));
      const cards = cardStore.inner.map(({ location }, response) => ({
        code,
        location,
        response,
      }));
      const select = await ask("select_card", {
        cards,
        min: 2,
        max: 2,
        cancelable: true,
      });
      act(select, "PICK #1", 0);
      const one = await next();
      act(one, "REMOVE #1", 0);
      act(await next(), "PICK #2", 0);
      act(await next(), "PICK #3", 0);
      act(await next(), "SUBMIT");
      const picked = window.__sent.at(-1).slice(3);
      const tribute = await ask("select_tribute", {
        min: 2,
        max: 1,
        cancelable: true,
        selectable_cards: cards.map((c, i) => ({
          ...c,
          level: i === 0 ? 2 : 1,
        })),
      });
      act(tribute, "PICK #1", 0);
      act(await next(), "SUBMIT");
      const sum = await ask("select_sum", {
        min: 1,
        max: 1,
        level_sum: 7,
        overflow: 0,
        must_select_cards: [{ ...cards[0], level1: 3 }],
        selectable_cards: [
          { ...cards[1], level1: 2, level2: 4 },
          { ...cards[2], level1: 1 },
        ],
      });
      act(sum, "PICK #1", 0);
      act(await next(), "SUBMIT");
      const toggle = {
        selectable_cards: [cards[0]],
        selected_cards: [cards[1]],
        min: 1,
        max: 2,
        finishable: true,
        cancelable: true,
      };
      for (const prefix of ["SELECT #1", "UNSELECT #2", "FINISH", "CANCEL"])
        act(await ask("select_unselect_card", toggle), prefix);
      await window.__place("SZONE", 2);
      act(await next(), "PLACE self SZONE[0]", 0);
      const last = await next();
      act(last, "PLACE self SZONE[2]");
      return {
        picked,
        remaining: last.actions.length,
        one: one.actions.length,
        tribute: tribute.actions.length,
        sum: sum.actions.length,
        sumQuestion: sum.question,
        count: window.__sent.length,
        log,
      };
    });
    expect(result).toMatchObject({
      picked: [2, 1, 2],
      remaining: 2,
      one: 4,
      tribute: 2,
      sum: 1,
      sumQuestion: expect.stringContaining("Required:"),
      count: 8,
    });
  },
);

bridgeTest(
  "modal decisions, announcements and counter payments",
  async (page) => {
    await fullGame(page);
    const result = await page.evaluate(async () => {
      const { ask, act, next, api, log } = window.__play;
      const { CardZone, CardPosition, StocGameMessage: G } = window.__protocol;
      const { AnnounceType } = G.MsgAnnounce;
      const code = 1000001;
      const options = [0, 1, 2].map((response) => ({ code, response }));
      const card = window.__card(CardZone.MZONE, 0, code);
      window.__stores.cardStore.inner = [card];
      act(await ask("select_yes_no", { effect_description: 1211 }), "YES");
      act(
        await ask("select_effect_yn", {
          code,
          location: card.location,
          effect_description: 1211,
        }),
        "NO",
      );
      act(
        await ask("select_position", {
          code,
          positions: [{ position: CardPosition.FACEUP_DEFENSE }],
        }),
        "POSITION FACEUP_DEFENSE",
      );
      act(
        await ask("select_option", { options: [{ code: 1211, response: 6 }] }),
        "OPTION #1",
      );
      act(await ask("rock_paper_scissors", {}), "OPTION #2");
      act(await ask("sort_card", { options }), "ORDER #3", 0);
      act(await next(), "ORDER #1", 0);
      act(await next(), "ORDER #2", 0);
      act(await next(), "SUBMIT sort");
      const ranks = window.__sent.at(-1).slice(3);
      act(await ask("sort_card", { options }), "KEEP");
      const counter = await ask("select_counter", {
        counter_type: 1,
        min: 2,
        options: [{ location: card.location, code, counter_count: 2 }],
      });
      act(counter, "TAKE", 0);
      act(await next(), "RETURN", 0);
      act(await next(), "TAKE", 0);
      act(await next(), "TAKE", 0);
      act(await next(), "SUBMIT counters");
      const counters = window.__sent.at(-1).slice(3);
      for (const announce_type of [AnnounceType.RACE, AnnounceType.Attribute]) {
        act(
          await ask("announce", {
            announce_type,
            min: 2,
            options: [
              { code: 0, response: 1 },
              { code: 1, response: 2 },
            ],
          }),
          "OPTION #1",
          0,
        );
        act(await next(), "OPTION #2", 0);
        act(await next(), "SUBMIT option");
      }
      act(
        await ask("announce", { announce_type: AnnounceType.Number, options }),
        "OPTION #2",
      );
      const declare = await ask("announce", {
        announce_type: AnnounceType.Card,
        options: [{ code: 1 }],
      });
      const missing = api.declarations(declare.requestId, "no such card");
      const valid = api.declarations(declare.requestId, code);
      if (api.observe().revision !== valid.revision)
        throw Error("Unexpected revision change");
      act(valid, "DECLARE 1000001");
      return { ranks, counters, missing, count: window.__sent.length, log };
    });
    expect(result).toMatchObject({
      ranks: [1, 2, 0],
      counters: [2, 0],
      missing: null,
      count: 12,
    });
  },
);

bridgeTest(
  "retry is a new decision and player takeover cancels a pending chain",
  async (page) => {
    await fullGame(page);
    const prompt = await page.evaluate(async () => {
      const { api, act, ask } = window.__play;
      const { cardStore } = window.__stores;
      const trap = window.__card(window.__protocol.CardZone.SZONE, 0, 1000001);
      cardStore.inner = [trap];
      const chain = {
        special_count: 1,
        chains: [{ location: trap.location, code: trap.code, response: 0 }],
      };
      const decision = await ask("select_chain", chain);
      act(decision, "PASS");
      const next = api.waitForDecision(decision.requestId);
      void window.__game("retry", {});
      const fresh = await next;
      if (!fresh || fresh.requestId === decision.requestId)
        throw Error("Missing retry");
      window.__pending = api.waitForDecision(fresh.requestId);
      return fresh;
    });
    expect(prompt.prompt).toBe("chain");
    await active(page);
    await page.keyboard.press("Escape");
    await stopped(page);
    expect(
      await page.evaluate(async (s) => {
        const { api } = window.__play;
        return [
          await window.__pending,
          api.act({
            requestId: s.requestId,
            revision: s.revision,
            actionId: s.actions[0].id,
          }),
          window.__sent.length,
        ];
      }, prompt),
    ).toEqual([null, "rejected", 1]);
  },
);

bridgeTest(
  "closing question keeps the next option and its revision intact",
  async (page) => {
    await fullGame(page);
    const question = await page.evaluate(async () => {
      const { HINT_NUMBER } =
        window.__protocol.StocGameMessage.MsgHint.HintType;
      await window.__game("hint", {
        hint_type: HINT_NUMBER,
        player: 1,
        hint_data: 1,
      });
      return window.__play.ask("select_yes_no", { effect_description: 1211 });
    });
    const yes = page.getByTestId("duel-yesno-yes");
    await expect(yes).toBeVisible();
    // Wait for the first dialog to enter before starting its close animation.
    await yes.click({ trial: true });
    const next = await page.evaluate(async (question) => {
      const { ask, act } = window.__play;
      act(question, "YES");
      const { HINT_NUMBER } =
        window.__protocol.StocGameMessage.MsgHint.HintType;
      await window.__game("hint", {
        hint_type: HINT_NUMBER,
        player: 1,
        hint_data: 7,
      });
      return ask("select_option", {
        options: [
          { code: 1211, response: 0 },
          { code: 1295, response: 1 },
        ],
      });
    }, question);
    expect(next.question).toContain("7");
    await expect(yes).toBeHidden();
    expect(
      await page.evaluate(() => window.__play.api.observe().question),
    ).toBe(next.question);
    expect(
      await page.evaluate((decision) => {
        window.__play.act(decision, "OPTION #2");
        return window.__sent.length;
      }, next),
    ).toBe(2);
  },
);

bridgeTest(
  "a response distinguishes attack and chain targets without revealing hidden cards",
  async (page) => {
    await fullGame(page);
    const state = await page.evaluate(async () => {
      const { ask, api } = window.__play;
      const { cardStore, matStore } = window.__stores;
      const {
        CardZone: { MZONE, SZONE, DECK },
        CardPosition,
      } = window.__protocol;
      const attacker = window.__card(MZONE, 0, 1000001, 1);
      const defender = window.__card(MZONE, 1, 1000001);
      const other = window.__card(MZONE, 2, 1000001);
      const hidden = window.__card(SZONE, 2, 98765432, 1);
      hidden.uuid = "private-target";
      hidden.location.position = CardPosition.FACEDOWN_DEFENSE;
      cardStore.inner = [defender, other, attacker, hidden];
      await window.__game("new_turn", { player: 1 });
      await window.__game("attack", {
        attacker_location: attacker.location,
        target_location: defender.location,
        direct_attack: false,
      });
      matStore.chainCards = [
        {
          code: 1000001,
          controller: 1,
          cardUuid: attacker.uuid,
          solved: false,
        },
      ];
      await window.__game("become_target", {
        locations: [other.location, hidden.location],
      });
      const before = await ask("select_chain", {
        special_count: 1,
        chains: [
          {
            location: defender.location,
            code: defender.code,
            response: 0,
          },
        ],
      });
      cardStore.inner[3].location.zone = DECK;
      await window.__game("attack", {
        attacker_location: attacker.location,
        direct_attack: true,
      });
      return [before, api.observe()];
    });
    const [before, after] = state;
    const monster = (i) =>
      before.cards.find((c) => c.side === "self" && c.sequence === i).id;
    expect(before.attackDeclaration).toMatchObject({
      attacker: { side: "opponent", zone: "MZONE", sequence: 0 },
      directAttack: false,
      target: { side: "self", sequence: 1, id: monster(1) },
    });
    expect(before.chains[0].targets).toEqual([
      { side: "self", zone: "MZONE", sequence: 2, id: monster(2) },
      { side: "opponent", zone: "SZONE", sequence: 2 },
    ]);
    expect(after.attackDeclaration.directAttack).toBe(true);
    expect(after.attackDeclaration.target).toBeUndefined();
    expect(after.chains[0].targets).toHaveLength(1);
    expect(JSON.stringify([state, buildAttachedRequest(before)])).not.toMatch(
      /private-target|98765432|Uuid/,
    );
  },
);

for (const [packet, practice, phase] of [
  ["MSG_WIN", true],
  ["STOC_DUEL_END", true],
  ["MSG_WIN", false],
  ["STOC_DUEL_END", false],
  ["MSG_WIN", false, true],
] as const) {
  const room = practice
    ? "direct main phase bridge"
    : phase
    ? "phase cleanup failure"
    : "ordinary room";
  test(`${room} a received result ${packet} preempts a blocking prompt on an open socket`, async ({
    page,
  }) => {
    await setup(page);
    await page.evaluate(async (practice) => {
      const { initSocket } = await import("/src/middleware/socket.ts");
      const { initUIContainer } = await import("/src/container/compat.ts");
      const Socket = window.WebSocket;
      window.WebSocket = class {
        readyState = Socket.OPEN;
        send(data) {
          window.__sent.push([...data]);
        }
        close() {
          this.readyState = Socket.CLOSED;
        }
      };
      try {
        initUIContainer(
          initSocket({
            ip: "wss://test.invalid",
            player: "local",
            passWd: "",
            onState: () => {},
            duel: {
              game: "playing",
              pendingChats: new Set(),
              turns: [],
              background: false,
              interrupted: false,
            },
          }),
          practice ? "practice" : "custom",
        );
      } finally {
        window.WebSocket = Socket;
      }
    }, practice);
    await page.evaluate(prepareMainPhase);
    await page.evaluate(async () => {
      const { pollSocketLooper } = await import("/src/service/executor.ts");
      const { YgoProPacket } = await import(
        "/src/api/ocgcore/ocgAdapter/packet.ts"
      );
      const { STOC_GAME_MSG, MSG_WIN, STOC_DUEL_END } = await import(
        "/src/api/ocgcore/ocgAdapter/protoDecl.ts"
      );
      void pollSocketLooper(window.__duel);
      const receive = (proto, ...data) =>
        window.__duel.conn.ws.onmessage({
          data: new YgoProPacket(
            data.length + 1,
            proto,
            Uint8Array.from(data),
          ).serialize().buffer,
        });
      window.__finish = (packet) =>
        packet === "MSG_WIN"
          ? receive(STOC_GAME_MSG, MSG_WIN, 1, 1)
          : receive(STOC_DUEL_END);
      receive(STOC_GAME_MSG, 13, 0, 187, 4, 0, 0);
    });
    await expect(page.getByTestId("duel-yesno-yes")).toBeVisible();
    if (phase) {
      const result = await page.evaluate(async (packet) => {
        await window.__idle();
        const { matStore } = window.__stores;
        const id = matStore.phase.command.id;
        const clear = matStore.clearPhaseCommands;
        matStore.clearPhaseCommands = () => {
          throw new Error("interrupted result cleanup");
        };
        try {
          window.__finish(packet);
        } finally {
          matStore.clearPhaseCommands = clear;
        }
        return [
          matStore.activeActions.phases(),
          matStore.activeActions.submitPhase(id, "end"),
          window.__sent,
        ];
      }, packet);
      expect(result).toEqual([[], false, []]);
    } else if (!practice) {
      const sent = await page.evaluate((packet) => {
        const button = document.querySelector('[data-testid="duel-yesno-yes"]');
        window.__finish(packet);
        button.click();
        return window.__sent;
      }, packet);
      expect(sent).toEqual([]);
    } else {
      const result = await page.evaluate(async (packet) => {
        const handle = window.neosDuelAgent.attach("play");
        const { requestId, revision, actions } = handle.observe();
        const waiting = handle.waitForDecision(requestId);
        window.__finish(packet);
        return {
          status: window.neosAgent.status(),
          receipt: handle.act({ requestId, revision, actionId: actions[0].id }),
          sent: window.__sent.length,
          next: await waiting,
          reason: await handle.stopped,
        };
      }, packet);
      expect(result).toMatchObject({
        status: { result: packet === "MSG_WIN" ? "loss" : null, duel: false },
        receipt: "rejected",
        sent: 0,
        next: null,
        reason: "finished",
      });
    }
    if (packet === "MSG_WIN")
      await expect(page.getByTestId("duel-end-modal")).toBeVisible();
    else await expect(page).toHaveURL(/\/match\/?$/);
    await stopped(page);
  });
}

bridgeTest(
  "modal preselection preserves the first response for a waiting agent",
  async (page) => {
    await fullGame(page);
    for (const prefix of ["CHAIN", "PASS", "PICK", "CANCEL"]) {
      const prompt = await page.evaluate(async (prefix) => {
        const { api, act } = window.__play;
        const { cardStore } = window.__stores;
        // Hand cards use the field picker. Use pile cards to exercise modal preselection.
        const { GRAVE, DECK } = window.__protocol.CardZone;
        const chain = ["CHAIN", "PASS"].includes(prefix);
        const card = window.__card(
          chain || prefix === "PICK" ? GRAVE : DECK,
          0,
          1000001,
        );
        cardStore.inner = [card];
        const initial = api.observe();
        if (initial.prompt === "idle") act(initial, "PHASE end");
        const waiting = api.waitForDecision();
        const options = [
          { code: card.code, location: card.location, response: 0 },
        ];
        if (chain)
          void window.__game("select_chain", {
            player: 0,
            special_count: 1,
            chains: options,
          });
        else
          void window.__game("select_card", {
            player: 0,
            min: 1,
            max: 1,
            cancelable: true,
            cards: options,
          });
        return waiting;
      }, prefix);
      await expect(page.getByTestId("duel-select-card-submit")).toBeEnabled();
      const current = await observe(page);
      expect(current).toEqual(prompt);
      await page.evaluate(
        ({ prompt, prefix }) => window.__play.act(prompt, prefix),
        { prompt, prefix },
      );
      await expect(page.getByTestId("duel-select-card-submit")).toBeHidden();
    }
  },
);

bridgeTest(
  "initiator follows the input across takeover and preserves the packet",
  async (page) => {
    const receipts = await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const events = [];
      window.__actions = events;
      window.__unsubscribe = onDuelAction((event) => events.push(event));
      const api = window.neosDuelAgent;
      const { requestId, revision, actions } = api.observe();
      const answer = {
        requestId,
        revision,
        actionId: actions[0].id,
        initiator: "human",
      };
      return [api.act(answer), api.act(answer)];
    });
    expect(receipts).toEqual(["submitted", "rejected"]);
    await idle(page);
    await page.keyboard.press("Escape");
    await stopped(page);
    await page.getByTestId("duel-phase-select").click();
    await page.getByTestId("duel-phase-end").click();
    const { events, packets } = await page.evaluate(async () => {
      await window.__game("select_place", {
        player: 0,
        count: 1,
        places: [
          {
            controller: 0,
            zone: window.__protocol.CardZone.MZONE,
            sequence: 0,
          },
        ],
      });
      window.__unsubscribe();
      await window.__idle();
      const { id } = window.__stores.matStore.phase.command;
      window.__stores.matStore.activeActions.submitPhase(id, "end");
      return { events: window.__actions, packets: window.__sent };
    });
    expect(events).toEqual([
      { kind: "idle", initiator: "agent", stage: "submit" },
      { kind: "idle", initiator: "human", stage: "submit" },
    ]);
    expect(packets).toHaveLength(4);
    expect(packets[0]).toEqual(packets[1]);
    expect(packets[0]).toEqual(packets[3]);
  },
);

async function offerCardPair(page: Page) {
  await page.evaluate(() => {
    const { cardStore } = window.__stores;
    const { MZONE } = window.__protocol.CardZone;
    cardStore.inner = [0, 1, 2].map((i) => window.__card(MZONE, i, 1000001));
    const cards = cardStore.inner.map(({ code, location }, response) => ({
      code,
      location,
      response,
    }));
    void window.__game("select_card", {
      player: 0,
      cards,
      min: 2,
      max: 2,
      cancelable: true,
    });
  });
  await expect(page.getByTestId("field-selection")).toBeVisible();
}

bridgeTest(
  "initiator changes when a human submits the agent's picks",
  async (page) => {
    await fullGame(page);
    await offerCardPair(page);
    await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const events = [];
      window.__actions = events;
      onDuelAction((event) => events.push(event));
      const { act, next } = window.__play;
      const step = await next();
      act(step, "PICK #1", 0);
      act(await next(), "PICK #2", 0);
    });
    const pet = page.getByTestId("agent-mascot");
    await expect(pet).toBeVisible();
    await stopButton(page).click();
    await stopped(page);
    await expect(pet).toHaveCount(0);
    await page.getByTestId("field-selection-submit").click();
    expect(await page.evaluate(() => window.__actions)).toEqual([
      { kind: "card", initiator: "agent", stage: "edit" },
      { kind: "card", initiator: "agent", stage: "edit" },
      { kind: "card", initiator: "human", stage: "submit" },
    ]);
    expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  },
);

bridgeTest(
  "a sent dialog keeps its initiator when cleanup resets the duel",
  async (page) => {
    const result = await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const events = [];
      onDuelAction((event) => events.push(event));
      const api = window.neosDuelAgent.attach("play");
      const waiting = api.waitForDecision(api.observe().requestId);
      void window.__game("select_yes_no", {
        player: 0,
        effect_description: 1211,
      });
      const { requestId, revision, actions } = await waiting;
      const answer = {
        requestId,
        revision,
        actionId: actions.find((a) => a.description === "YES").id,
      };
      const { matStore } = window.__stores;
      const clear = matStore.clearPhaseCommands;
      matStore.clearPhaseCommands = () => {
        throw new Error("interrupted cleanup");
      };
      try {
        return {
          receipts: [api.act(answer), api.act(answer)],
          packets: window.__sent.length,
          events,
        };
      } finally {
        matStore.clearPhaseCommands = clear;
      }
    });
    expect(result).toEqual({
      receipts: ["submitted", "rejected"],
      packets: 1,
      events: [{ kind: "yesNo", initiator: "agent", stage: "submit" }],
    });
    await stopped(page);
  },
);

for (const kind of ["card", "chain", "toggle"]) {
  bridgeTest(
    "offline input leaves the original " + kind + " for a human",
    async (page) => {
      await fullGame(page);
      const result = await page.evaluate(async (kind) => {
        const { onDuelAction } = await import("/src/stores/duelAction.ts");
        const { duelSelection } = await import("/src/stores/duelSelection.ts");
        const { connectionStore } = await import(
          "/src/stores/connectionStore.ts"
        );
        const { api, ask } = window.__play;
        const { cardStore } = window.__stores;
        const { GRAVE, MZONE } = window.__protocol.CardZone;
        const events = [];
        window.__actions = events;
        onDuelAction((event) => events.push(event));
        cardStore.inner = [0, 1].map((i) =>
          window.__card(kind === "card" ? GRAVE : MZONE, i, 1000001),
        );
        const cards = cardStore.inner.map(({ code, location }, response) => ({
          code,
          location,
          response,
        }));
        const prompt =
          kind === "chain"
            ? await ask("select_chain", { special_count: 1, chains: cards })
            : kind === "toggle"
            ? await ask("select_unselect_card", {
                selectable_cards: cards,
                selected_cards: [],
                min: 1,
                max: 2,
                finishable: false,
                cancelable: true,
              })
            : await ask("select_card", {
                cards,
                min: 1,
                max: 1,
                cancelable: true,
              });
        const prefix =
          kind === "chain" ? "PASS" : kind === "toggle" ? "SELECT" : "PICK";
        const { requestId, revision, actions } = prompt;
        const answer = {
          requestId,
          revision,
          actionId: actions.find((action) =>
            action.description.startsWith(prefix),
          ).id,
        };
        const original = duelSelection.state.request;
        // The browser detects lost connectivity before the offline event reaches the store.
        Object.defineProperty(navigator, "onLine", {
          configurable: true,
          value: false,
        });
        const first = api.act(answer);
        Reflect.deleteProperty(navigator, "onLine");
        connectionStore.offline = false;
        return {
          receipts: [first, api.act(answer)],
          events,
          packets: window.__sent.length,
          preserved:
            duelSelection.state.active &&
            original === duelSelection.state.request,
          selected: [...duelSelection.state.selected],
        };
      }, kind);
      expect(result).toEqual({
        receipts: ["rejected", "rejected"],
        events: [],
        packets: 0,
        preserved: true,
        selected: [],
      });
      await stopped(page);
      if (kind === "card") {
        await page.getByTestId("duel-select-card-option").nth(1).click();
        await page.getByTestId("duel-select-card-submit").click();
      } else {
        await page
          .locator('[data-testid="duel-card"][data-card-selectable="true"]')
          .nth(1)
          .click();
        if (kind === "chain")
          await page.getByTestId("field-selection-submit").click();
      }
      expect(await page.evaluate(() => window.__sent.length)).toBe(1);
      expect(
        await page.evaluate(() =>
          window.__actions.filter((a) => a.stage === "submit"),
        ),
      ).toEqual([{ kind, initiator: "human", stage: "submit" }]);
    },
  );
}

for (const kind of ["sort", "option"]) {
  bridgeTest(
    "list edits survive both directions of takeover for " + kind,
    async (page) => {
      const sort = kind === "sort";
      const items = page
        .getByTestId(sort ? "duel-sort-card-option" : "duel-option-item")
        .filter({ visible: true });
      await page.evaluate(async (sort) => {
        const { onDuelAction } = await import("/src/stores/duelAction.ts");
        window.__actions = [];
        onDuelAction((event) => window.__actions.push(event));
        const { AnnounceType } = window.__protocol.StocGameMessage.MsgAnnounce;
        window.__openList = () => {
          if (sort)
            void window.__game("sort_card", {
              player: 0,
              options: [0, 1, 2].map((response) => ({
                code: 1000001,
                response,
              })),
            });
          else
            void window.__game("announce", {
              player: 0,
              announce_type: AnnounceType.Attribute,
              min: 2,
              options: [1, 2, 4].map((response, code) => ({ code, response })),
            });
        };
        window.__openList();
      }, sort);
      await expect(items).toHaveCount(3);
      await page.evaluate(
        (prefix) => {
          const api = window.neosDuelAgent;
          const { requestId, revision, actions } = api.observe();
          const actionId = actions.find((a) =>
            a.description.startsWith(prefix),
          ).id;
          if (api.act({ requestId, revision, actionId }) !== "submitted")
            throw Error("Edit rejected");
          api.stop();
        },
        sort ? "ORDER #3" : "OPTION #1",
      );
      await expect(items.nth(sort ? 2 : 0)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      if (sort) await page.getByTestId("duel-sort-card-quick-select").click();
      else {
        await items.nth(1).click();
        await page.getByTestId("duel-option-submit").click();
      }
      await expect(items).toHaveCount(0);
      const packets = () =>
        page.evaluate(() => window.__sent.map((p) => p.slice(3)));
      expect(await packets()).toEqual([sort ? [1, 2, 0] : [3, 0, 0, 0]]);
      await page.evaluate(() => window.__openList());
      await expect(items).toHaveCount(3);
      expect(
        await items.evaluateAll((nodes) =>
          nodes.map((n) => n.getAttribute("aria-pressed")),
        ),
      ).toEqual(["false", "false", "false"]);
      await items.nth(1).click();
      const picked = await page.evaluate((sort) => {
        const api = window.neosDuelAgent;
        const first = api.observe();
        for (const prefix of sort
          ? ["ORDER #3", "ORDER #1", "SUBMIT"]
          : ["OPTION #3", "SUBMIT"]) {
          const { requestId, revision, actions } = api.observe();
          const actionId = actions.find((a) =>
            a.description.startsWith(prefix),
          ).id;
          if (api.act({ requestId, revision, actionId }) !== "submitted")
            throw Error("Missing edit");
        }
        return first.question;
      }, sort);
      expect(picked).toContain("Picked: #2");
      expect(await packets()).toEqual(
        sort
          ? [
              [1, 2, 0],
              [2, 0, 1],
            ]
          : [
              [3, 0, 0, 0],
              [6, 0, 0, 0],
            ],
      );
      const edits = await page.evaluate(() =>
        window.__actions.map(({ kind, stage, initiator }) => [
          kind,
          stage,
          initiator,
        ]),
      );
      expect(edits).toEqual([
        [kind, "edit", "agent"],
        ...(!sort ? [[kind, "edit", "human"]] : []),
        [kind, "submit", "human"],
        [kind, "edit", "human"],
        [kind, "edit", "agent"],
        ...(sort ? [[kind, "edit", "agent"]] : []),
        [kind, "submit", "agent"],
      ]);
    },
  );
}

bridgeTest(
  "manual and CDP decisions keep the same packet sequence",
  async (page) => {
    await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      window.__actions = [];
      onDuelAction((event) => window.__actions.push(event));
      window.__ask = (kind) => {
        const code = 1000001;
        const { CardPosition, StocGameMessage } = window.__protocol;
        const prompts = {
          select_yes_no: { effect_description: 1211 },
          select_position: {
            code,
            positions: [
              CardPosition.FACEUP_ATTACK,
              CardPosition.FACEUP_DEFENSE,
            ].map((position) => ({ position })),
          },
          sort_card: {
            options: [0, 1, 2].map((response) => ({ code, response })),
          },
          announce: {
            announce_type: StocGameMessage.MsgAnnounce.AnnounceType.Attribute,
            min: 2,
            options: [1, 2, 4].map((response, code) => ({ code, response })),
          },
        };
        void window.__game(kind, { player: 0, ...prompts[kind] });
      };
    });
    const traces = [];
    for (const initiator of ["human", "agent"]) {
      const step = async (prefix: string, input: () => Promise<void>) => {
        const before = await observe(page);
        expect(
          before.actions.some((a) => a.description.startsWith(prefix)),
        ).toBe(true);
        if (initiator === "human") await input();
        else {
          const { requestId, revision, actions } = before;
          const actionId = actions.find((a) =>
            a.description.startsWith(prefix),
          )!.id;
          expect(
            await page.evaluate((answer) => window.neosDuelAgent.act(answer), {
              requestId,
              revision,
              actionId,
            }),
          ).toBe("submitted");
        }
        return [
          before.prompt,
          before.question,
          before.actions.map((a) => a.description),
        ];
      };
      const ask = async (kind: string, testId: string) => {
        await page.evaluate((kind) => window.__ask(kind), kind);
        await expect(page.getByTestId(testId).first()).toBeVisible();
      };
      const trace = [];
      await ask("select_yes_no", "duel-yesno-yes");
      trace.push(
        await step("YES", () => page.getByTestId("duel-yesno-yes").click()),
      );
      await ask("select_position", "duel-position-option");
      trace.push(
        await step("POSITION FACEUP_DEFENSE", () =>
          page.getByTestId("duel-position-option").nth(1).click(),
        ),
      );
      await ask("sort_card", "duel-sort-card-option");
      for (const i of [2, 0, 1])
        trace.push(
          await step("ORDER #" + (i + 1), () =>
            page.getByTestId("duel-sort-card-option").nth(i).click(),
          ),
        );
      trace.push(
        await step("SUBMIT sort", () =>
          page.getByTestId("duel-sort-card-submit").click(),
        ),
      );
      await ask("announce", "duel-option-item");
      for (const i of [0, 1])
        trace.push(
          await step("OPTION #" + (i + 1), () =>
            page.getByTestId("duel-option-item").nth(i).click(),
          ),
        );
      trace.push(
        await step("SUBMIT option", () =>
          page.getByTestId("duel-option-submit").click(),
        ),
      );
      const { events, packets } = await page.evaluate(() => ({
        events: window.__actions.splice(0),
        packets: window.__sent.splice(0),
      }));
      expect(packets).toEqual([
        [5, 0, 1, 1, 0, 0, 0],
        [5, 0, 1, 4, 0, 0, 0],
        [4, 0, 1, 1, 2, 0],
        [5, 0, 1, 3, 0, 0, 0],
      ]);
      expect(events).toEqual(
        trace.map(([kind], i) => ({
          kind,
          initiator,
          stage: [0, 1, 5, 8].includes(i) ? "submit" : "edit",
        })),
      );
      traces.push(trace);
    }
    expect(traces[1]).toEqual(traces[0]);
  },
);

bridgeTest(
  "replacement invalidates both rendered controls and agent IDs before the next input",
  async (page) => {
    const result = await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const { choosePlace } = await import("/src/service/duel/choosePlace.ts");
      const events = [];
      onDuelAction((event) => events.push(event));
      const api = window.neosDuelAgent;
      api.observe();
      const places = await window.__place("MZONE", 2);
      const { context } = window.__duel;
      const initial = api.observe();
      const old = context.placeStore.of(context, places[0]).interactivity;
      await window.__place("MZONE", 2);
      const fresh = api.observe();
      const stale = [
        choosePlace(window.__duel, old),
        api.act({
          requestId: initial.requestId,
          revision: initial.revision,
          actionId: initial.actions[0].id,
        }),
      ];
      const wait = api.waitForDecision(fresh.requestId);
      const first = window.__game("select_yes_no", {
        player: 0,
        effect_description: 1211,
      });
      const question = await wait;
      await window.__idle();
      await first;
      const late = api.act({
        requestId: question.requestId,
        revision: question.revision,
        actionId: question.actions[0].id,
      });
      return {
        stale,
        late,
        events,
        sent: window.__sent,
        next: api.observe().prompt,
      };
    });
    expect(result).toEqual({
      stale: [false, "rejected"],
      late: "rejected",
      events: [],
      sent: [],
      next: "idle",
    });
    await expect(page.getByTestId("duel-yesno-yes")).toBeHidden();
    await expect(page.locator('[data-place-selectable="true"]')).toHaveCount(0);
  },
);

bridgeTest(
  "observer and replay skip both waiting and automatic responses",
  async (page) => {
    const result = await page.evaluate(async () => {
      const { matStore, replayStore } = window.__stores;
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      const events = [];
      onDuelAction((event) => events.push(event));
      for (const replay of [false, true]) {
        matStore.selfType = replay ? 1 : 100;
        replayStore.isReplay = replay;
        await window.__game("select_yes_no", {
          player: 0,
          effect_description: 1211,
        });
        await window.__game("select_chain", {
          player: 0,
          chains: [],
          special_count: 0,
        });
        await window.__place("SZONE", 1);
        if (window.neosDuelAgent) throw Error("Unexpected decision");
      }
      return { events, sent: window.__sent };
    });
    expect(result).toEqual({ events: [], sent: [] });
    await expect(page.getByTestId("duel-yesno-yes")).toBeHidden();
  },
);

bridgeTest(
  "a failed manual card send preserves the picks and the retry submits once",
  async (page) => {
    await page.evaluate(async () => {
      const { onDuelAction } = await import("/src/stores/duelAction.ts");
      window.__actions = [];
      onDuelAction((event) => window.__actions.push(event));
      const { cardStore } = window.__stores;
      cardStore.inner = [0, 1].map((i) =>
        window.__card(window.__protocol.CardZone.GRAVE, i, 1000001),
      );
      void window.__game("select_card", {
        player: 0,
        cancelable: true,
        min: 1,
        max: 1,
        cards: cardStore.inner.map(({ code, location }, response) => ({
          code,
          location,
          response,
        })),
      });
    });
    const pick = page.getByTestId("duel-select-card-option").nth(1);
    const submit = page.getByTestId("duel-select-card-submit");
    await pick.click();
    await page.evaluate(() =>
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: false,
      }),
    );
    await submit.click();
    await expect(pick).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.__sent)).toEqual([]);
    await page.evaluate(async () => {
      Reflect.deleteProperty(navigator, "onLine");
      const { connectionStore } = await import(
        "/src/stores/connectionStore.ts"
      );
      connectionStore.offline = false;
    });
    await submit.click();
    expect(
      await page.evaluate(() => [window.__sent, window.__actions]),
    ).toEqual([
      [[3, 0, 1, 1, 1]],
      [
        { kind: "card", stage: "edit", initiator: "human" },
        { kind: "card", stage: "submit", initiator: "human" },
      ],
    ]);
  },
);

bridgeTest(
  "identical position replacements accept only the new button binding",
  async (page) => {
    await page.evaluate(async () => {
      const { displayPositionModal, positionState } = await import(
        "/src/service/duel/decisions.ts"
      );
      const { FACEUP_ATTACK, FACEUP_DEFENSE } = window.__protocol.CardPosition;
      const open = () =>
        displayPositionModal([FACEUP_ATTACK, FACEUP_DEFENSE], 1000001);
      void open();
      const first = positionState.request;
      window.__replacePosition = () => {
        void open();
        return first.submit(FACEUP_ATTACK);
      };
    });
    const button = page.getByTestId("duel-position-option").nth(1);
    await expect(button).toBeVisible();
    expect(await page.evaluate(() => window.__replacePosition())).toBe(false);
    await button.click();
    expect(await page.evaluate(() => window.__sent)).toEqual([
      [5, 0, 1, 4, 0, 0, 0],
    ]);
    await expect(button).toBeHidden();
  },
);

for (const kind of ["card", "chain"]) {
  bridgeTest(
    "a failed automatic response still allows manual " + kind,
    async (page) => {
      await page.evaluate(async (kind) => {
        const { onDuelAction } = await import("/src/stores/duelAction.ts");
        window.__actions = [];
        onDuelAction((event) => window.__actions.push(event));
        const { cardStore, matStore, ChainSetting } = window.__stores;
        Object.defineProperty(navigator, "onLine", {
          configurable: true,
          value: false,
        });
        if (kind === "chain") {
          matStore.chainSetting = ChainSetting.CHAIN_IGNORE;
          void window.__game("select_chain", {
            player: 0,
            chains: [],
            special_count: 0,
          });
        } else {
          const card = window.__card(window.__protocol.CardZone.GRAVE, 0, 1000001);
          cardStore.inner = [card];
          void window.__game("select_card", {
            player: 0,
            cancelable: false,
            min: 1,
            max: 1,
            cards: [{ code: card.code, location: card.location, response: 0 }],
          });
        }
      }, kind);
      const submit = page.getByTestId(
        kind === "card" ? "duel-select-card-submit" : "duel-yesno-yes",
      );
      await expect(submit).toBeVisible();
      expect(
        await page.evaluate(async () => {
          const { connectionStore } = await import(
            "/src/stores/connectionStore.ts"
          );
          const offline = connectionStore.offline;
          Reflect.deleteProperty(navigator, "onLine");
          connectionStore.offline = false;
          return [offline, window.__actions, window.__sent];
        }),
      ).toEqual([true, [], []]);
      await submit.click();
      expect(
        await page.evaluate(() => [window.__actions, window.__sent]),
      ).toEqual([
        [
          {
            kind: kind === "card" ? "card" : "confirm",
            initiator: "human",
            stage: "submit",
          },
        ],
        [kind === "card" ? [3, 0, 1, 1, 0] : [5, 0, 1, 255, 255, 255, 255]],
      ]);
    },
  );
}

bridgeTest(
  "cleanup failure after a sent response preserves the replacement",
  async (page) => {
    const result = await page.evaluate(async () => {
      const { displayYesNoModal, yesNoState } = await import(
        "/src/service/duel/decisions.ts"
      );
      const { matStore } = window.__stores;
      const original = displayYesNoModal("original");
      const first = yesNoState.request;
      const clear = matStore.clearPhaseCommands;
      matStore.clearPhaseCommands = () => {
        matStore.clearPhaseCommands = clear;
        void displayYesNoModal("replacement");
        throw new Error("interrupted cleanup");
      };
      const sent = first.submit(true);
      return [sent, await original, first.submit(true), window.__sent];
    });
    expect(result).toEqual([true, true, false, [[5, 0, 1, 1, 0, 0, 0]]]);
    await page.getByTestId("duel-yesno-no").click();
    expect(await page.evaluate(() => window.__sent)).toEqual([
      [5, 0, 1, 1, 0, 0, 0],
      [5, 0, 1, 0, 0, 0, 0],
    ]);
  },
);

for (const automatic of [false, true]) {
  bridgeTest(
    `synchronous replacement keeps its own hints after ${automatic ? "automatic" : "manual"} selection`,
    async (page) => {
      await page.evaluate(async (automatic) => {
        const { displayOptionModal } = await import(
          "/src/service/duel/decisions.ts"
        );
        const { cardStore, matStore } = window.__stores;
        const card = window.__card(window.__protocol.CardZone.GRAVE, 0, 1000001);
        cardStore.inner = [card];
        const socket = window.__duel.conn.ws;
        const send = socket.send.bind(socket);
        socket.send = (data) => {
          socket.send = send;
          send(data);
          void displayOptionModal("replacement", [{ info: "new", response: 2 }], 1);
          matStore.hint.esHint = "next";
          matStore.hint.esSelectHint = "new choice";
        };
        window.__original = window.__game("select_card", {
          player: 0,
          cancelable: !automatic,
          min: 1,
          max: 1,
          cards: [{ code: card.code, location: card.location, response: 0 }],
        });
      }, automatic);
      if (!automatic) await page.getByTestId("duel-select-card-submit").click();
      await expect(page.getByTestId("duel-option-modal")).toContainText("next");
      expect(
        await page.evaluate(async () => {
          await window.__original;
          const { esHint, esSelectHint } = window.__stores.matStore.hint;
          return [esHint, esSelectHint, window.__sent];
        }),
      ).toEqual(["next", "new choice", [[3, 0, 1, 1, 0]]]);
    },
  );
}

bridgeTest(
  "retirement releases the old wait even when phase cleanup fails",
  async (page) => {
    const stale = await page.evaluate(async () => {
      const { displayYesNoModal, yesNoState } = await import(
        "/src/service/duel/decisions.ts"
      );
      const original = displayYesNoModal("first");
      const first = yesNoState.request;
      const { matStore } = window.__stores;
      const clear = matStore.clearPhaseCommands;
      matStore.clearPhaseCommands = () => {
        throw new Error("interrupted retirement");
      };
      try {
        void window.__game("select_yes_no", {
          player: 0,
          effect_description: 1211,
        });
        await original;
        return first.submit(true);
      } finally {
        matStore.clearPhaseCommands = clear;
      }
    });
    expect(stale).toBe(false);
    await page.getByTestId("duel-yesno-no").click();
    expect(await page.evaluate(() => window.__sent)).toEqual([
      [5, 0, 1, 0, 0, 0, 0],
    ]);
  },
);

for (const mode of ["next", "hint", "disconnect"]) {
  bridgeTest(
    "unanswered selection releases only its own hints on " + mode,
    async (page) => {
      await page.evaluate(() => {
        const { matStore, cardStore } = window.__stores;
        matStore.hint.esHint = "old title";
        matStore.hint.esSelectHint = "old instructions";
        const card = window.__card(window.__protocol.CardZone.GRAVE, 0, 1000001);
        cardStore.inner = [card];
        window.__original = window.__game("select_card", {
          player: 0,
          cancelable: true,
          min: 1,
          max: 1,
          cards: [{ code: card.code, location: card.location, response: 0 }],
        });
      });
      await expect(page.getByTestId("duel-select-card-submit")).toBeVisible();
      const state = await page.evaluate(async (mode) => {
        const { resetDuelDialogs } = await import("/src/stores/duelDialogs.ts");
        const { matStore } = window.__stores;
        if (mode === "hint") matStore.hint.esHint = "new title";
        if (mode === "disconnect") resetDuelDialogs(true);
        else await window.__game("wait", {});
        await window.__original;
        return [matStore.hint.esHint, matStore.hint.esSelectHint, window.__sent];
      }, mode);
      expect(state).toEqual([
        mode === "hint" ? "new title" : undefined,
        undefined,
        [],
      ]);
    },
  );
}

bridgeTest(
  "retired counter focus cannot write into a shorter replacement",
  async (page) => {
    await page.evaluate(async () => {
      const { displayCheckCounterModal, counterState } = await import(
        "/src/service/duel/counters.ts"
      );
      const { MZONE, GRAVE } = window.__protocol.CardZone;
      const cards = [MZONE, GRAVE].map((zone) => window.__card(zone, 0, 1000001));
      window.__stores.cardStore.inner = cards;
      const options = cards.map(({ code, location }) => ({
        code,
        location,
        max: 1,
      }));
      const open = (size) =>
        displayCheckCounterModal({
          min: 1,
          counterType: 1,
          options: options.slice(0, size),
        });
      void open(2);
      window.__replaceCounter = () => {
        void open(1);
        return counterState;
      };
    });
    const bar = page.getByTestId("field-counter");
    await expect(bar).toBeVisible();
    const focused = await bar.getByRole("button").first().evaluate((old) => {
      const state = window.__replaceCounter();
      old.click();
      return state.focused;
    });
    expect(focused).toBe(-1);
    await expect(bar.getByRole("button")).toHaveCount(1);
    await page.evaluate(async () => {
      const { counterState } = await import("/src/service/duel/counters.ts");
      counterState.payment.set(0, 1);
    });
    await bar.getByRole("button").click();
    expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  },
);

bridgeTest(
  "mascot only follows accepted answers in this grant",
  async (page) => {
    const pet = page.getByTestId("agent-mascot");
    await expect(pet).toHaveCount(0);
    const stale = await observe(page);
    await active(page);
    await expect(pet).toHaveCount(0);
    await idle(page);
    expect(await page.evaluate(submit, stale)).toBe("rejected");
    await expect(pet).toHaveCount(0);

    for (const [model, appearance] of [
      ["GPT", "GPT"],
      ["claude-sonnet", "Claude"],
      ["DeepSeek", "DeepSeek"],
      ["unrecognized", "Robot"],
      ["GPT", "GPT"],
      [undefined, "Robot"],
    ] as const) {
      const { requestId, revision, actions } = await observe(page);
      const answer = { requestId, revision, actionId: actions[0].id };
      expect(
        await page.evaluate(
          (input) => window.neosDuelAgent.act(input),
          model ? { ...answer, model } : answer,
        ),
      ).toBe("submitted");
      await expect(pet).toHaveAttribute("data-model", appearance);
      if (appearance === "Robot") {
        await expect(pet.locator("svg")).toBeVisible();
      } else {
        await expect(pet.locator("div")).toHaveCSS(
          "background-image",
          /companions/,
        );
      }
      await expect(pet).toHaveCSS("pointer-events", "none");
      await expect(pet).toHaveAttribute("data-stage", "idle");
      await idle(page);
    }
    expect(await page.evaluate(() => window.__sent.length)).toBe(6);
    await page.evaluate(() => {
      void window.__game("win", { win_player: 0, reason: 1 });
    });
    await stopped(page);
    await expect(pet).toHaveCount(0);
    await setupBridge(page);
    await observe(page);
    await active(page);
    await expect(pet).toHaveCount(0);
  },
);

for (const failure of ["error", "stall"]) {
  bridgeTest(
    `mascot artwork ${failure} never blocks play or later robot gestures`,
    async (page) => {
      const pet = page.getByTestId("agent-mascot");
      const gate = Promise.withResolvers<void>();
      await page.route(/companions[^/]*\.webp$/, async (route) => {
        await gate.promise;
        await route.abort();
      });
      try {
        const { requestId, revision, actions } = await observe(page);
        const result = await page.evaluate(
          (input) => window.neosDuelAgent.act(input),
          { requestId, revision, actionId: actions[0].id, model: "GPT" },
        );
        expect(result).toBe("submitted");
        expect(await page.evaluate(() => window.__sent.length)).toBe(1);
        if (failure === "error") gate.resolve();
        await expect(pet.locator("svg")).toBeVisible();
        await expect(pet).toHaveText("GPT");
        await expect(pet).toHaveAttribute("data-stage", "idle");

        await idle(page);
        expect(await page.evaluate(submit, await observe(page))).toBe(
          "submitted",
        );
        await expect(pet).toHaveAttribute("data-model", "Robot");
        await expect(pet).toHaveAttribute("data-stage", "idle");
        await page.keyboard.press("Escape");
        await stopped(page);
        await expect(pet).toHaveCount(0);
      } finally {
        gate.resolve();
      }
    },
  );
}

bridgeTest(
  "mascot releases a mixed burst during loading and retries on synchronous reattachment",
  async (page) => {
    const pet = page.getByTestId("agent-mascot");
    const gate = Promise.withResolvers<void>();
    await page.route(
      /companions[^/]*\.webp$/,
      async (route) => {
        await gate.promise;
        await route.abort();
      },
      { times: 1 },
    );
    try {
      await fullGame(page);
      await offerCardPair(page);
      await page.evaluate(async () => {
        const { act, next } = window.__play;
        act(await next(), "PICK #1", 0, "GPT");
        act(await next(), "PICK #2", 0);
      });
      // The known action and the robot both run before the two-second timeout.
      await expect(pet).toHaveAttribute("data-model", "Robot", {
        timeout: 1500,
      });
      await expect(pet).toHaveAttribute("data-stage", "idle");
      gate.resolve();
      await page.evaluate(async () => {
        const { act, next } = window.__play;
        act(await next(), "REMOVE #1", 0, "Claude");
      });
      await expect(pet).toHaveText("Claude");
      await expect(pet.locator("svg")).toBeVisible();
      const result = await page.evaluate(() => {
        window.neosDuelAgent.stop();
        const api = window.neosDuelAgent;
        const { requestId, revision, actions } = api.observe();
        return api.act({
          requestId,
          revision,
          actionId: actions[0].id,
          model: "DeepSeek",
        });
      });
      expect(result).toBe("submitted");
      await expect(pet).toHaveText("DeepSeek");
      await expect(pet.locator("div")).toHaveCSS(
        "background-image",
        /companions/,
      );
    } finally {
      gate.resolve();
    }
  },
);

bridgeTest(
  "mascot animates a burst of edits and submit in order",
  async (page) => {
    await fullGame(page);
    await offerCardPair(page);
    await page.evaluate(async () => {
      const { act, next } = window.__play;
      const step = await next();
      window.__beats = [];
      // Record each actual gesture, including two identical consecutive edits.
      document.addEventListener("animationstart", (event) => {
        const pet = event.target.closest('[data-testid="agent-mascot"]');
        if (pet && /pick|press/.test(event.animationName))
          window.__beats.push([pet.dataset.stage, pet.dataset.model]);
      });
      act(step, "PICK #1", 0, "GPT");
      act(await next(), "PICK #2", 0, "Claude");
      act(await next(), "SUBMIT");
    });
    const pet = page.getByTestId("agent-mascot");
    await expect(pet).toHaveAttribute("data-stage", "idle");
    expect(await page.evaluate(() => window.__beats)).toEqual([
      ["edit", "GPT"],
      ["edit", "Claude"],
      ["submit", "Robot"],
    ]);
    await idle(page);
    await page.getByTestId("duel-phase-select").click();
    await expect(pet).toHaveCount(0);
    await page.getByTestId("duel-phase-end").click();
    expect(await page.evaluate(() => window.__sent.length)).toBe(2);
  },
);

bridgeTest(
  "a pinned card leaves the mascot and selection accessible",
  async (page) => {
    await offerCardPair(page);
    const pet = page.getByTestId("agent-mascot");
    const detail = page.getByTestId("duel-card-detail");
    await page
      .locator('[data-testid="duel-card"][data-card-sequence="0"]')
      .click();
    await expect(detail).toBeVisible();
    await expect(pet).toHaveCount(0);
    const { requestId, revision, actions } = await observe(page);
    const actionId = actions.find((a) =>
      a.description.startsWith("PICK #2"),
    ).id;
    expect(
      await page.evaluate((input) => window.neosDuelAgent.act(input), {
        requestId,
        revision,
        actionId,
        model: "Claude",
      }),
    ).toBe("submitted");
    await expect(pet).toBeVisible();
    const bounds = await detail.evaluate(
      (node) =>
        node.closest(".neos-drawer-content").getBoundingClientRect().bottom,
    );
    expect(bounds).toBeLessThan((await pet.boundingBox())!.y);

    await page.evaluate(async () => {
      const { settingStore } = await import("/src/stores/settingStore/index.ts");
      settingStore.saveDuelConfig({ showFps: true });
    });
    await page.setViewportSize({ width: 1000, height: 280 });
    const inspector = page.locator(
      ".duel-inspection-detail .neos-drawer-content",
    );
    await expect(inspector).toBeVisible();
    const box = (await inspector.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(120);
    expect((await pet.boundingBox())!.x).toBeGreaterThan(box.x + box.width);
    const fps = (await page.getByTestId("duel-fps").boundingBox())!;
    expect((await pet.boundingBox())!.y).toBeGreaterThan(fps.y + fps.height);
    await expect(stopButton(page)).toBeVisible();
    if (process.env.AGENT_EVIDENCE)
      await page.screenshot({
        path: process.env.AGENT_EVIDENCE + "/short.png",
      });
    await page.getByTestId("field-selection-submit").click();
    await expect(pet).toHaveCount(0);
    expect(await page.evaluate(() => window.__sent.length)).toBe(1);
  },
);

bridgeTest(
  "mascot clears the extra deck and honors motion preferences",
  async (page) => {
    await page.setViewportSize({ width: 1000, height: 920 });
    await page.evaluate(async () => {
      const { settingStore } = await import(
        "/src/stores/settingStore/index.ts"
      );
      settingStore.animation.enabled = false;
      const { EXTRA, SZONE } = window.__protocol.CardZone;
      window.__stores.cardStore.inner = [
        window.__card(EXTRA, 0, 1000001),
        window.__card(SZONE, 5, 47355498),
      ];
    });
    const pet = page.getByTestId("agent-mascot");
    const stack = page.locator(
      '[data-testid="duel-card"][data-card-zone="EXTRA"]',
    );
    const count = page.locator(
      '[data-player="me"] [data-testid="duel-zone-count"][data-zone="EXTRA"]',
    );
    await expect(stack).toBeVisible();
    await expect(count).toHaveText("1");
    const { requestId, revision, actions } = await observe(page);
    expect(
      await page.evaluate((input) => window.neosDuelAgent.act(input), {
        requestId,
        revision,
        actionId: actions[0].id,
        model: "DeepSeek",
      }),
    ).toBe("submitted");
    await expect(pet).toBeVisible();
    if (process.env.AGENT_EVIDENCE)
      await page.screenshot({
        path: process.env.AGENT_EVIDENCE + "/narrow.png",
      });
    const animated = () =>
      pet.evaluate((el) => el.getAnimations({ subtree: true }).length);
    expect(await animated()).toBe(0);
    const box = (await pet.boundingBox())!;
    for (const target of [count, stack]) {
      const bounds = (await target.boundingBox())!;
      expect(box.y + box.height).toBeLessThan(bounds.y);
    }
    const field = page.locator(
      '[data-testid="duel-card"][data-card-zone="SZONE"][data-card-sequence="5"]',
    );
    await expect(field).toBeVisible();
    const life = page.locator(
      '[data-testid="duel-player-life"][data-player="me"]',
    );
    for (const height of [780, 370]) {
      await page.setViewportSize({ width: 360, height });
      await expect
        .poll(async () => {
          const card = (await field.boundingBox())!;
          const icon = (await pet.boundingBox())!;
          const panel = (await life.boundingBox())!;
          return (
            icon.y + icon.height < panel.y &&
            (height === 780
              ? icon.y + icon.height < card.y
              : icon.x + icon.width < card.x)
          );
        })
        .toBe(true);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(async () => {
      const { settingStore } = await import(
        "/src/stores/settingStore/index.ts"
      );
      settingStore.animation.enabled = true;
    });
    await expect(pet).toHaveAttribute("data-stage", "idle");
    expect(await animated()).toBe(0);
  },
);
