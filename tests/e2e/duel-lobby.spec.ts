import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  type Download,
  expect,
  type Page,
  test,
  type WebSocketRoute,
} from "@playwright/test";
import {
  type YGOProMsgBase,
  YGOProMsgDamage,
  YGOProMsgDraw,
  YGOProMsgNewPhase,
  YGOProMsgNewTurn,
  YGOProMsgStart,
  YGOProMsgWin,
  YGOProStocDuelStart,
  YGOProStocGameMsg,
  YGOProStocJoinGame,
  YGOProStocReplay,
  YGOProStocTypeChange,
  YGOProStocWaitingSide,
} from "ygopro-msg-encode";

import { CTOS_JOIN_GAME } from "../../src/api/ocgcore/ocgAdapter/protoDecl";
import { returningDeckEditor } from "./helpers/deckTour";
import { readYdkDeck } from "./helpers/live";
import {
  mockLobbyResources,
  mockLobbySignIn,
  returningLobby,
} from "./helpers/lobbyResources";
import { serverReplayPayload } from "./helpers/serverReplay";

test.beforeEach(returningDeckEditor);
test.beforeEach(returningLobby);

test("Safari and the web app manifest share a full-size Home Screen icon", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const touch = page.locator('link[rel="apple-touch-icon"]');
  const manifest = page.locator('link[rel="manifest"]');
  const manifestURL = await manifest.evaluate(
    (link: HTMLLinkElement) => link.href,
  );
  const response = await page.request.get(manifestURL);
  const { icons } = await response.json();
  const icon = icons.find(
    (item: { sizes: string }) => item.sizes === "512x512",
  );
  expect(icon).toMatchObject({ type: "image/png" });
  await expect(touch).toHaveAttribute("sizes", "512x512");
  const url = new URL(icon.src, manifestURL).href;
  // Vite fingerprints the HTML link but the manifest keeps its relative URL.
  const touchURL = await touch.evaluate((link: HTMLLinkElement) => link.href);
  const [apple, installed] = await Promise.all([
    page.request.get(touchURL),
    page.request.get(url),
  ]);
  await expect(apple).toBeOK();
  await expect(installed).toBeOK();
  expect((await apple.body()).equals(await installed.body())).toBe(true);
  const size = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, url);
  expect(size).toEqual([512, 512]);
});

for (const touch of [true, false]) {
  test.describe(touch ? "portrait phone" : "desktop", () => {
    test.use({
      viewport: touch
        ? { width: 390, height: 844 }
        : { width: 1366, height: 900 },
      hasTouch: touch,
      isMobile: touch,
    });

    test("lobby account menu omits diagnostic history and still opens settings", async ({
      page,
    }) => {
      await mockLobbyResources(page);
      await page.goto("/match", { waitUntil: "domcontentloaded" });
      const account = page.getByRole("button", { name: "账号菜单" });
      const settings = page.getByRole("menuitem", { name: "系统设置" });
      const heading = page.getByRole("heading", { name: "决斗大厅" });
      const activate = touch ? "tap" : "click";
      await account[activate]();
      await expect(settings).toBeVisible();
      await expect(page.getByText(/帮助与反馈|最近诊断编号/)).toHaveCount(0);
      await heading[activate]();
      await expect(settings).toBeHidden();
      await account[activate]();
      await settings[activate]();
      await expect(
        page.getByRole("dialog", { name: "系统设置" }),
      ).toBeVisible();
    });
  });
}

test("account menu sign-in returns to the lobby and start works after reload", async ({
  page,
}) => {
  await mockLobbyResources(page);
  // Neither SSO nor authenticated lobby navigation needs a finished database.
  const database = Promise.withResolvers<void>();
  await page.route("**/cards.cdb", async (route) => {
    await database.promise;
    await route.fallback();
  });
  await mockLobbySignIn(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "账号菜单" }).click();
  await page.getByRole("menuitem", { name: "登录萌卡" }).click();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await page.getByRole("link", { name: "主页" }).click();
  await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "开始游戏" }).click();
  await expect(page).toHaveURL(/\/match$/);
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  expect(await page.evaluate(() => window.neosAgent?.status().loaded)).toBe(
    false,
  );
  await expect(page.getByRole("button", { name: /MC竞技匹配/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /MC娱乐匹配/ })).toBeDisabled();
  database.resolve();
  await page.waitForFunction(() => window.neosAgent?.status().loaded);
  await expect(page.getByRole("button", { name: /MC竞技匹配/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /MC娱乐匹配/ })).toBeEnabled();
  await page.getByTestId("match-deck-select").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "Hero" })
    .click();
  await expect(page.getByTestId("match-deck-select")).toContainText("Hero");
  await expect(page.locator(".neos-select-dropdown:visible")).toHaveCount(0);
  const deckPreview = page.getByRole("region", { name: "当前出战卡组" });
  await expect(deckPreview.getByRole("heading")).toHaveText("Hero");
  await expect(deckPreview.locator("dd")).toHaveCount(3);
  const replay = page.getByTestId("match-mode-replay");
  await replay.press("Enter");
  await expect(page.getByRole("dialog", { name: "选择回放" })).toBeVisible();
  await expect(page.getByRole("dialog").locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(replay).toBeFocused();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.routeWebSocket(/tiramisu.*:8923/, (socket) => {
    socket.send(JSON.stringify({ event: "init", data: [] }));
  });
  await page.getByRole("button", { name: /MC观战列表/ }).click();
  const search = page.getByRole("dialog").getByRole("textbox");
  await search.fill("duelist");
  await expect(search).toHaveValue("duelist");
  await expect
    .poll(async () => (await search.boundingBox())?.width ?? 0)
    .toBeGreaterThan(160);
  await search.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("shows the full Brazilian Portuguese deck label on hover and keyboard focus", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("language", "br"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const rail = page.getByRole("navigation");
  const label = rail.getByText("Montagem de baralho", { exact: true });
  const rightInset = () =>
    label.evaluate((element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      return (
        element.closest("nav")!.getBoundingClientRect().right -
        text.getBoundingClientRect().right
      );
    });
  await rail.hover();
  await expect(label).toHaveCSS("opacity", "1");
  await expect.poll(rightInset).toBeGreaterThan(0);
  await page.mouse.move(600, 300);
  await expect(label).toHaveCSS("opacity", "0");
  await page.keyboard.press("Tab");
  await expect(rail.getByRole("link", { name: "NEOS" })).toBeFocused();
  await expect(label).toHaveCSS("opacity", "1");
  await expect.poll(rightInset).toBeGreaterThan(0);
  await rail.getByRole("link", { name: "Página Inicial" }).click();
  await page.mouse.move(620, 280);
  await expect(label).toHaveCSS("opacity", "0");
  await rail.hover();
  const compact = rail.getByRole("button", { name: "Navegação compacta" });
  await compact.click();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await expect(label).toHaveCSS("opacity", "0");
  await page.mouse.move(620, 280);
  await rail.hover();
  await expect(compact).toHaveAttribute("aria-pressed", "false");
  await expect(label).toHaveCSS("opacity", "1");
  await expect.poll(rightInset).toBeGreaterThan(0);
});

test("invalid language is ignored and Taiwan and Japanese choices persist", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => {
    if (localStorage.getItem("language") === null) {
      localStorage.setItem("language", "pt");
    }
  });
  const rail = page.getByRole("navigation");
  const dialog = page.getByRole("dialog");
  const choices = dialog.getByRole("radio");
  const openLanguage = async (settings: string, language: string) => {
    await rail.getByRole("button", { name: settings }).click();
    await dialog.getByRole("tab", { name: language }).click();
  };
  const check = async (
    stored: string,
    html: string,
    home: string,
    start: string,
  ) => {
    await expect(page.locator("html")).toHaveAttribute("lang", html);
    await expect(rail.getByRole("link", { name: home })).toBeAttached();
    await expect(
      page.getByRole("button", { name: start, exact: true }),
    ).toBeEnabled();
    expect(await page.evaluate(() => localStorage.getItem("language"))).toBe(
      stored,
    );
  };
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await check("pt", "zh-CN", "主页", "开始游戏");
  await openLanguage("系统设置", "语言");
  await expect(choices).toHaveCount(5);
  for (const [index, label] of [
    "简体中文",
    "繁體中文（台灣）",
    "English",
    "Português do Brasil",
    "日本語",
  ].entries()) {
    await expect(choices.nth(index)).toHaveAccessibleName(label);
  }
  await expect(choices.first()).toBeChecked();
  await dialog.getByText("繁體中文（台灣）").click();
  await check("tw", "zh-TW", "首頁", "開始遊戲");
  await page.reload({ waitUntil: "domcontentloaded" });
  await check("tw", "zh-TW", "首頁", "開始遊戲");
  await openLanguage("系統設定", "語言");
  await expect(
    dialog.getByRole("radio", { name: "繁體中文（台灣）" }),
  ).toBeChecked();
  await page.screenshot({
    path: info.outputPath("taiwan-settings.png"),
    animations: "disabled",
  });
  await dialog.getByText("简体中文").click();
  await check("manual:cn", "zh-CN", "主页", "开始游戏");
  await openLanguage("系统设置", "语言");
  const database = page.waitForRequest("**/ja-JP/cards.cdb*");
  const strings = page.waitForRequest("**/ja-JP/strings.conf*");
  await dialog.getByText("日本語").click();
  await Promise.all([database, strings]);
  await check("ja", "ja", "ホーム", "ゲーム開始");
  await page.reload({ waitUntil: "domcontentloaded" });
  await check("ja", "ja", "ホーム", "ゲーム開始");
  await openLanguage("システム設定", "言語");
  await expect(dialog.getByRole("radio", { name: "日本語" })).toBeChecked();
  await page.screenshot({
    path: info.outputPath("settings.png"),
    animations: "disabled",
  });
  await dialog.getByText("简体中文").click();
  await check("manual:cn", "zh-CN", "主页", "开始游戏");
  await openLanguage("系统设置", "语言");
  await dialog.getByText("English").click();
  await check("en", "en", "Home Page", "Start game");
  await openLanguage("System Settings", "Language");
  await dialog.getByText("Português do Brasil").click();
  await check("br", "pt-BR", "Página Inicial", "Iniciar jogo");
});

test("Taiwan deck picker, replay and filter localize shared resource labels", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => localStorage.setItem("language", "tw"));
  await page.route("**/strings.conf", (route) =>
    route.fulfill({ body: "!system 1021 魔法师" }),
  );
  await page.goto("/match");
  await expect(page.getByRole("heading", { name: "決鬥大廳" })).toBeVisible();
  await page.getByTestId("match-deck-select").click();
  await expect(
    page.getByText("本機牌組", { exact: true }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("taiwan-picker.png"),
    animations: "disabled",
  });
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "Hero" })
    .click();
  await expect(
    page.getByRole("region", { name: "目前出戰牌組" }),
  ).toContainText("主牌組");
  await page.getByTestId("match-mode-replay").click();
  const replay = page.getByRole("dialog", { name: "選擇重播檔" });
  await expect(replay.getByRole("button", { name: "擷取牌組" })).toBeVisible();
  await replay
    .locator('input[type="file"]')
    .setInputFiles("tests/e2e/fixtures/replays/1/replay.yrp3d");
  await page.screenshot({
    path: info.outputPath("taiwan-replay.png"),
    animations: "disabled",
  });
  await replay.getByRole("button", { name: "開始重播" }).click();
  await expect(page.getByTestId("replay-advance")).toHaveAccessibleName(
    "下一步",
  );
  await expect(page.getByTestId("duel-leave")).toHaveText("離開重播");
  await page.getByTestId("duel-leave").click();
  await page.getByRole("button", { name: "牌組編輯" }).click();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await page.getByRole("button", { name: /篩選/ }).first().click();
  const filter = page.getByRole("dialog", { name: "卡片篩選" });
  await expect(filter.getByText("鐘擺刻度")).toBeVisible();
  await filter.getByRole("combobox", { name: "種族" }).click();
  await expect(
    page.locator(".neos-select-item-option").filter({ hasText: /^魔法師$/ }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("!system_1021"))).toBe(
    "魔法师",
  );
  await page.screenshot({
    path: info.outputPath("taiwan-filter.png"),
    animations: "disabled",
  });
});

test("Japanese settings localize the overflow menu in a narrow window", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => localStorage.setItem("language", "ja"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "システム設定" }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  const dialog = page.getByRole("dialog");
  const more = dialog.locator(".neos-tabs-nav-more");
  await expect(more).toHaveText("その他");
  await expect(dialog.getByRole("img", { name: "close" })).toHaveCount(0);
  await more.hover();
  const list = page.getByRole("listbox", { name: "その他" });
  await expect(list).toBeVisible();
  await page.screenshot({
    path: info.outputPath("overflow.png"),
    animations: "disabled",
  });
  await list.getByRole("option", { name: "アニメーション" }).click();
  await expect(
    dialog.getByRole("tab", { name: "アニメーション", selected: true }),
  ).toBeVisible();
});

test("Japanese lobby, deck filter and replay controls use localized labels", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => localStorage.setItem("language", "ja"));
  await page.route("**/strings.conf", (route) =>
    route.fulfill({
      body: "!system 1020 戦士族\n!system 1021 魔法使い族\n!system 1001 手札",
    }),
  );
  await page.goto("/match");
  await expect(
    page.getByRole("heading", { name: "デュエルロビー" }),
  ).toBeVisible();
  await page.getByTestId("match-deck-select").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "Hero" })
    .click();
  await expect(page.getByRole("region", { name: "使用デッキ" })).toContainText(
    "メインデッキ",
  );
  await page.getByTestId("match-mode-appearance").click();
  const appearance = page.getByRole("dialog", { name: "外観・スリーブ" });
  await appearance.getByRole("textbox").fill("灰流うらら");
  await expect(
    appearance.getByText("スリーブ 1種類", { exact: false }),
  ).toBeVisible();
  await appearance.getByRole("button", { name: "完了" }).click();
  await page.getByTestId("match-mode-single-player").click();
  await page.getByTestId("single-player-ai-select").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "通常モンスター" })
    .click();
  await expect(page.getByTestId("single-player-deck-preview")).toContainText(
    "通常モンスター",
  );
  await page.keyboard.press("Escape");
  await page.getByTestId("match-mode-replay").click();
  const replay = page.getByRole("dialog", { name: "リプレイを選択" });
  await expect(
    replay.getByRole("button", { name: "デッキを抽出" }),
  ).toBeVisible();
  await replay
    .locator('input[type="file"]')
    .setInputFiles("tests/e2e/fixtures/replays/1/replay.yrp3d");
  await replay.getByRole("button", { name: "再生開始" }).click();
  await expect(page.getByTestId("replay-advance")).toHaveAccessibleName(
    "次の操作",
  );
  await expect(page.getByTestId("duel-leave")).toHaveText("リプレイを終了");
  await page.getByTestId("duel-leave").click();
  await page.getByRole("button", { name: "デッキ編集" }).click();
  await expect(
    page.getByRole("button", { name: "カードデータベース", exact: true }),
  ).toBeVisible();
  const search = page.getByTestId("deck-search-input");
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await search.fill("青眼");
  await page
    .locator(".neos-input-affix-wrapper")
    .filter({ has: search })
    .getByRole("button", { name: "クリア", exact: true })
    .click();
  await expect(search).toHaveValue("");
  await page
    .getByRole("button", { name: /絞り込み/ })
    .first()
    .click();
  const filter = page.getByRole("dialog", { name: "カードの絞り込み" });
  for (const name of ["数値を増やす", "数値を減らす"]) {
    await expect(filter.getByRole("button", { name })).toHaveCount(4);
  }
  await filter.getByRole("combobox", { name: "種族" }).click();
  await expect(
    page
      .locator(".neos-select-item-option")
      .filter({ hasText: /^魔法使い族$/ }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("filter.png"),
    animations: "disabled",
  });
});

test.describe("phone layout", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("keeps long mode labels and the deck controls inside the viewport", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("language", "br"));
    await page.goto("/match/", { waitUntil: "domcontentloaded" });
    const replay = page.getByTestId("match-mode-replay");
    await expect(replay).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(390);
    for (const control of [
      page.getByRole("navigation"),
      page.getByTestId("match-deck-select"),
      replay,
    ]) {
      const box = await control.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    }
    await replay.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Fechar" })
      .click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button", { name: "Menu de navegação" }).click();
    await page.getByRole("menuitem", { name: "Página Inicial" }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("touch tablet navigation", () => {
  test.use({
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    isMobile: true,
  });
  test("opens a labeled menu without hovering", async ({ page }) => {
    await page.goto("/match/", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "导航菜单" }).tap();
    await page.getByRole("menuitem", { name: "主页" }).tap();
    await expect(page).toHaveURL(/\/$/);
  });
});

const fixtureLogin =
  "?sso=" +
  encodeURIComponent(
    Buffer.from(
      "id=12345&external_id=12345&username=lobby-test&name=Preview",
    ).toString("base64"),
  );

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test.describe(`phone navigation at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("shows all icons and single-line labels on first open", async ({
      page,
    }) => {
      await page.goto("/match/" + fixtureLogin, {
        waitUntil: "domcontentloaded",
      });
      const toggle = page.getByRole("button", { name: "导航菜单" });
      await toggle.tap();
      const items = page.getByRole("menuitem");
      await expect(items).toHaveText(["主页", "匹配", "组卡"]);
      for (const item of await items.all()) {
        const icon = item.locator("svg");
        await expect(icon).toBeInViewport({ ratio: 1 });
        const box = (await icon.boundingBox())!;
        expect(box.width).toBeGreaterThan(0);
        expect(box.width).toBeLessThanOrEqual(32);
        expect(box.height).toBe(box.width);
        const label = item.locator("span");
        await expect(label).toBeInViewport({ ratio: 1 });
        expect(
          await label.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getClientRects().length;
          }),
        ).toBe(1);
      }

      await items.getByText("匹配").tap();
      await expect(page).toHaveURL(/\/match$/);
      await toggle.tap();
      await items.getByText("主页").tap();
      await expect(page).toHaveURL(/\/$/);
      await toggle.tap();
      await items.getByText("组卡").tap();
      await expect(page).toHaveURL(/\/build$/);
    });
  });
}

async function delayDeckEditor(page: Page) {
  await mockLobbyResources(page);
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route("**/strings.conf*", async (route) => {
    await promise;
    await route.fulfill({ body: "!system 1000 Deck" });
  });
  return resolve;
}

function sampleShutter(page: Page) {
  return page.evaluate(async () => {
    const frames = [];
    const start = performance.now();
    while (performance.now() - start < 5000) {
      const time = await new Promise<number>((resolve) =>
        requestAnimationFrame(resolve),
      );
      const veil = document.querySelector('[data-testid="route-veil"]');
      if (!veil) {
        if (frames.length) return frames;
        continue;
      }
      const panel = getComputedStyle(veil, "::before");
      const y = new DOMMatrix(
        panel.transform === "none" ? undefined : panel.transform,
      ).m42;
      frames.push({
        time,
        position: y / parseFloat(panel.height),
        path: location.pathname,
        visiblePage: document.querySelector('[data-testid="match-mode-replay"]')
          ? "/match"
          : document.querySelector('[data-testid="deck-start-training"]')
          ? "/build"
          : document.querySelector('main img[src$="neos-arrival.webp"]')
          ? "/"
          : null,
        phase: veil.getAttribute("data-phase"),
      });
    }
    throw new Error("The route shutter did not complete within five seconds");
  });
}

function expectContinuousTravel(
  frames: Awaited<ReturnType<typeof sampleShutter>>,
  from: string,
  to: string,
) {
  const changed = frames.findIndex((frame) => frame.visiblePage !== from);
  expect(changed).toBeGreaterThan(0);
  expect(frames[changed].position).toBeCloseTo(0, 2);
  expect(frames.slice(changed).every((f) => f.visiblePage === to)).toBe(true);
  expect(frames[0].position).toBeLessThan(-0.9);
  expect(Math.max(...frames.map((f) => f.position))).toBeCloseTo(0);
  expect(frames.at(-1)!.position).toBeLessThan(-0.99);
  for (let i = 1; i < frames.length; i++) {
    const dt = frames[i].time - frames[i - 1].time;
    // The easing curve travels less than five panel heights per close duration.
    expect(Math.abs(frames[i].position - frames[i - 1].position)).toBeLessThan(
      0.04 + (5 * dt) / 340,
    );
  }
}

test("navigation during the first entrance keeps the pending editor covered", async ({
  page,
}) => {
  const release = await delayDeckEditor(page);
  try {
    await page.goto("/" + fixtureLogin, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("site-entrance")).toBeVisible();
    await page.locator('nav a[href="/build"]').press("Enter");
    const veil = page.getByTestId("route-veil");
    await expect(veil).toBeVisible();
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    await page.waitForTimeout(1350);
    await expect(veil).toBeVisible();
    await expect(page.locator("main")).toHaveJSProperty("inert", true);
    release();
    await expect(page).toHaveURL(/\/build$/);
    await expect(veil).toBeHidden();
  } finally {
    release();
  }
});

test("reducing motion releases the glass shutter during a pending navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const release = await delayDeckEditor(page);
  try {
    await page.goto("/match/" + fixtureLogin, {
      waitUntil: "domcontentloaded",
    });
    const entrance = page.getByTestId("site-entrance");
    await expect(entrance).toBeVisible();
    const paneColor = (el: Element) =>
      getComputedStyle(el, "::before").backgroundColor;
    const background = await page
      .locator("html")
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await entrance.evaluate(paneColor)).toBe(background);
    await expect(entrance).toBeHidden();

    await page.locator('nav a[href="/build"]').press("Enter");
    const veil = page.getByTestId("route-veil");
    await expect(veil).toBeVisible();
    expect(await veil.evaluate(paneColor)).toBe(background);
    await expect(page.locator("main")).toHaveJSProperty("inert", true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(veil).toBeHidden();
    await expect(page.locator("main")).toHaveJSProperty("inert", false);
    release();
    await expect(page.getByTestId("deck-start-training")).toBeVisible();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(entrance).toHaveCount(0);
    await expect(veil).toBeHidden();
    await expect(page.locator("main")).toHaveJSProperty("inert", false);
  } finally {
    release();
  }
});

test("the closed shutter blocks replay and the rail can cancel or finish navigation", async ({
  page,
}, info) => {
  const release = await delayDeckEditor(page);
  try {
    await page.goto("/match/" + fixtureLogin, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    const replay = page.getByTestId("match-mode-replay");
    const box = (await replay.boundingBox())!;
    const build = page.locator('nav a[href="/build"]');
    const match = page.locator('nav a[href="/match"]');
    const veil = page.getByTestId("route-veil");
    const waitClosed = () =>
      expect
        .poll(() =>
          veil.evaluate((el) => {
            const transform = getComputedStyle(el, "::before").transform;
            return new DOMMatrix(transform === "none" ? undefined : transform)
              .m42;
          }),
        )
        .toBe(0);
    await build.click();
    await waitClosed();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.screenshot({ path: info.outputPath("closed-veil.png") });
    await match.click();
    await expect(veil).toBeHidden();
    await replay.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(replay).toBeFocused();
    await expect(page.locator(".neos-modal-mask:visible")).toHaveCount(0);
    const slow = sampleShutter(page);
    await build.click();
    await waitClosed();
    release();
    await expect(page).toHaveURL(/\/build$/);
    await expect(veil).toBeHidden();

    expectContinuousTravel(await slow, "/match", "/build");
    let from = "/build";
    for (const href of ["/", "/build", "/match"]) {
      const cached = sampleShutter(page);
      await page.locator('nav a[href="' + href + '"]').click();
      await expect(veil).toBeVisible();
      await expect(page).toHaveURL(new RegExp(href + "$"));
      await expect(veil).toBeHidden();
      expectContinuousTravel(await cached, from, href);
      from = href;
    }
    const subpathVisits = await page.evaluateHandle(() => {
      const activity: string[] = [];
      const observer = new MutationObserver(() => {
        const veil = document.querySelector('[data-testid="route-veil"]');
        if (veil) activity.push(location.pathname);
      });
      observer.observe(document.body, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: ["data-phase"],
      });
      return { activity, observer };
    });
    for (const pathname of ["/match/custom", "/match/watch"]) {
      await page.evaluate((pathname) => {
        history.pushState({}, "", pathname);
        dispatchEvent(new PopStateEvent("popstate"));
      }, pathname);
      await expect(page).toHaveURL(new RegExp(pathname + "$"));
      await expect(veil).toBeHidden();
    }
    expect(
      await subpathVisits.evaluate(({ activity, observer }) => {
        observer.disconnect();
        return activity;
      }),
    ).toEqual([]);
  } finally {
    release();
  }
});

test("an editor commit between shutter frames completes both movements", async ({
  page,
}, info) => {
  const release = await delayDeckEditor(page);
  try {
    await page.goto("/" + fixtureLogin, { waitUntil: "domcontentloaded" });
    await page.evaluate(async () => {
      await import("/src/ui/BuildDeck/index.tsx");
    });
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    const samples = sampleShutter(page);
    await page.locator('nav a[href="/build"]').press("Enter");
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="route-veil"]');
      if (!el) return false;
      const panel = getComputedStyle(el, "::before");
      const progress =
        new DOMMatrix(panel.transform === "none" ? undefined : panel.transform)
          .m42 / parseFloat(panel.height);
      return progress > -1 && progress < -0.5;
    });
    release();
    const frames = await samples;
    await writeFile(info.outputPath("mid-close.json"), JSON.stringify(frames));
    const commit = frames.find((f) => f.path === "/build");
    expect(commit?.phase).toBe("closing");
    expect(commit!.position).toBeLessThan(-0.01);
    expectContinuousTravel(frames, "/", "/build");
  } finally {
    release();
  }
});

test("replay deck extraction takes focus and keeps the field sharp", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await page.getByTestId("match-mode-replay").click();
  await page
    .locator("input[type=file]")
    .setInputFiles(path.resolve("tests/e2e/fixtures/replays/1/replay.yrp3d"));
  const shutter = await page.locator("main").evaluateHandle((main) => {
    const activity: boolean[] = [];
    const observer = new MutationObserver(() => activity.push(main.inert));
    observer.observe(main, { attributes: true, attributeFilter: ["inert"] });
    return { activity, observer };
  });
  await page.getByRole("button", { name: /开始回放/ }).click();
  await expect(page).toHaveURL(/\/duel/);
  const trigger = page.getByTestId("replay-extract-decks");
  await expect(trigger).toBeVisible();
  expect(
    await shutter.evaluate(({ activity, observer }) => {
      observer.disconnect();
      return activity;
    }),
  ).not.toContain(true);
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "提取录像卡组" });
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await expect(page.locator(".neos-modal-mask:visible")).toHaveCSS(
    "backdrop-filter",
    "none",
  );
  await page.keyboard.press("Tab");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("replay-dialog.png") });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("the deck filter keeps keyboard selection until cleared and restores focus", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  const trigger = page.getByRole("button", { name: /筛选/ }).first();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "卡片筛选" });
  const level = dialog.getByRole("combobox", { name: "星级" });
  await level.click();
  await level.press("ArrowDown");
  await level.press("Enter");
  const item = dialog.locator(".neos-select-selection-item");
  await expect(item).toHaveCount(1);
  await level.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(item).toHaveCount(1);
  await dialog.getByRole("button", { name: "清空" }).click();
  await expect(item).toHaveCount(0);
  await dialog.getByRole("button", { name: "确定" }).click();
  await trigger.click();
  await expect(item).toHaveCount(0);
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(trigger).toBeFocused();
});

test("the deck picker keeps keyboard focus and a checked choice without a left stripe", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const picker = page.getByTestId("match-deck-select");
  const shelf = page
    .getByRole("region", { name: "当前出战卡组" })
    .getByRole("link");
  await expect(shelf).toContainText("Drytron");
  await expect(shelf).toHaveCSS("border-left-width", "1px");
  await expect(page.locator("label", { hasText: /^卡组$/ })).toHaveCSS(
    "border-left-width",
    "1px",
  );

  await picker.click();
  const selected = page.locator(".neos-select-item-option-selected");
  await expect(selected).toHaveText("Drytron");
  await expect(selected).toHaveCSS("box-shadow", "none");
  await expect(selected.locator(".anticon-check")).toBeVisible();
  await expect(picker.locator(".neos-select-selector")).toHaveCSS(
    "outline-style",
    "solid",
  );
  const search = picker.getByRole("combobox");
  const active = page.locator(".neos-select-item-option-active");
  await search.press("ArrowDown");
  await expect(active).toHaveText("Hero");
  await expect(selected).toHaveText("Drytron");
  await expect(selected.locator(".anticon-check")).toBeVisible();
  await expect(active).toHaveCSS("box-shadow", "none");
  await search.fill("Hero");
  await expect(active).toHaveText("Hero");
  await expect(active).toHaveCSS("box-shadow", "none");
  await expect(active).toHaveCSS("background-color", "rgb(35, 73, 98)");
  await expect(shelf).toContainText("Drytron");
  await search.press("Enter");
  await expect(shelf).toContainText("Hero");
  await picker.click();
  await expect(selected).toHaveText("Hero");
  await expect(selected.locator(".anticon-check")).toBeVisible();

  await page.emulateMedia({ forcedColors: "active" });
  await expect(active).toHaveCSS("text-decoration-line", "underline");
  await expect(selected.locator(".anticon-check")).toBeVisible();
});

test("the entire lobby deck preview opens the selected deck for editing", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const preview = page.getByRole("region", { name: "当前出战卡组" });
  const link = preview.getByRole("link");
  const name = page.getByPlaceholder("请输入卡组名字");
  const pick = async (deck: string) => {
    await page.getByTestId("match-deck-select").click();
    await page.locator(`.neos-select-item-option[title="${deck}"]`).click();
    await expect(link).toHaveAccessibleName(`卡组编辑 ${deck}`);
  };
  const checkEditor = async (deck: string) => {
    const expected = await readYdkDeck(
      `neos-assets/structure-decks/${deck}.ydk`,
      deck,
    );
    await expect(page).toHaveURL(/\/build$/);
    await expect(name).toHaveValue(deck);
    await expect(page.getByTestId("route-veil")).toBeHidden();
    for (const zone of ["main", "extra", "side"] as const) {
      const cards = page
        .locator(`[data-deck-zone="${zone}"]`)
        .getByTestId("deck-card");
      expect(
        await cards.evaluateAll((nodes) =>
          nodes.map((node) => Number(node.getAttribute("data-card-code"))),
        ),
      ).toEqual(expected[zone]);
    }
  };

  await pick("Hero");
  await expect(preview.locator("dd")).toHaveText(["40", "15", "14"]);
  await preview.getByRole("heading").click();
  await checkEditor("Hero");
  await page.goBack();
  await pick("Drytron");
  for (const click of [
    () => preview.locator("dd").first().click(),
    () => preview.locator("img").last().click(),
    () => link.click({ position: { x: 16, y: 16 } }),
    () => page.getByRole("button", { name: "卡组编辑" }).click(),
  ]) {
    await click();
    await checkEditor("Drytron");
    await page.goBack();
  }
  await expect(link).toBeVisible();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await link.press("Enter");
  await checkEditor("Drytron");
  await name.fill("Drytron V2");
  await expect(name).toHaveValue("Drytron V2");
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
});

test("the lobby preview preserves unsaved edits until switching is confirmed", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const link = page
    .getByRole("region", { name: "当前出战卡组" })
    .getByRole("link");
  const name = page.getByPlaceholder("请输入卡组名字");
  await link.click();
  await expect(name).toHaveValue("Drytron");
  await name.click();
  await name.fill("草稿");
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
  await page.goBack();
  await link.click();
  await expect(name).toHaveValue("草稿");
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await page.getByTestId("match-deck-select").click();
  await page.locator('.neos-select-item-option[title="Hero"]').click();
  await expect(link).toContainText("Hero");
  await link.click();
  await page.getByRole("button", { name: "继续编辑" }).click();
  await expect(name).toHaveValue("草稿");
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
  await page.goBack();
  await link.click();
  await page.getByRole("button", { name: "放弃修改并切换" }).click();
  await expect(name).toHaveValue("Hero");
});

test("navigation dismisses the editor's unsaved deck confirmation", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const edit = page.getByRole("button", { name: /卡组编辑/ });
  await edit.click();
  const name = page.getByPlaceholder("请输入卡组名字");
  await expect(name).toHaveValue("Drytron");
  await name.click();
  await name.fill("未保存草稿");
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
  await page.getByRole("button", { name: "Hero", exact: true }).click();
  const confirm = page.getByRole("button", {
    name: "放弃修改并切换",
    exact: true,
  });
  await expect(confirm).toBeVisible();
  await page.goBack();
  await expect(edit).toBeVisible();
  await expect(confirm).toHaveCount(0);
  await edit.click();
  await expect(name).toHaveValue("未保存草稿");
});

test("sorted counts stay legible after choosing a deck search order", async ({
  page,
}, info) => {
  await mockLobbyResources(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  const sort = page.getByRole("button", { name: /排列/ });
  await sort.click();
  await page.getByText("从新到旧", { exact: true }).click();
  await page.mouse.move(0, 0);
  const count = sort.locator("span").filter({ hasText: /^\(\d+\)$/ });
  await expect(count).toHaveCSS("color", "rgb(8, 15, 28)");
  await sort.focus();
  await expect(count).toHaveCSS("color", "rgb(8, 15, 28)");
  await sort.hover();
  await expect(count).toHaveCSS("color", "rgb(8, 15, 28)");
  await page.screenshot({ path: info.outputPath("sort-count.png") });
});

test("closing successive lobby dialogs leaves no visible mask", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const mask = page.locator(".neos-modal-mask:visible");
  for (const mode of ["replay", "custom-room", "single-player", "appearance"]) {
    await page.getByTestId("match-mode-" + mode).click();
    await expect(mask).toHaveCount(1);
    await page.getByRole("dialog").locator(".neos-modal-close").click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(mask).toHaveCount(0);
  }
});

test("Enter follows account links once from the row and from its anchor", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  const trigger = page.getByRole("button", { name: "账号菜单" });
  const clicks = await page.evaluateHandle(() => {
    const links: string[] = [];
    document.addEventListener(
      "click",
      (event) => {
        const link =
          event.target instanceof Element &&
          event.target.closest('[role="menuitem"] a[href]');
        if (link) {
          event.preventDefault();
          links.push(link.textContent ?? "");
        }
      },
      true,
    );
    return links;
  });
  const labels = ["个人中心", "萌卡社区", "决斗数据库"];
  for (const [index, name] of labels.entries()) {
    // Reopening under a stationary pointer may not fire a new mouseenter.
    await page.mouse.move(0, 0);
    await trigger.press("Enter");
    const row = page.getByRole("menuitem", { name });
    const first = page.getByRole("menuitem", { name: labels[0] });
    // Tab enters the active row. Arrow navigation moves focus to the nested links.
    await first.hover();
    await expect(first).toHaveClass(/neos-dropdown-menu-item-active/);
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    for (let n = 1; n <= index; n++) {
      await page.keyboard.press("ArrowDown");
      await expect(page.getByRole("link", { name: labels[n] })).toBeFocused();
    }
    await page.keyboard.press("Enter");
    await expect(row).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(await clicks.jsonValue()).toEqual(labels.slice(0, index + 1));
  }
});

test("keyboard menu selection hands focus to the import dialog or returns it to the trigger", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  const add = page.getByTestId("deck-library-add");
  await add.click({ trial: true });
  await add.press("Enter");
  const items = page.getByRole("menuitem");
  await expect(items).toHaveCount(3);
  await items.first().click({ trial: true });
  await page.keyboard.press("Tab");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("menuitem", { name: /从本地文件导入/ }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(items).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();

  const sort = page.getByRole("button", { name: /排列/ });
  await sort.press("Enter");
  const newest = page.getByRole("menuitem", { name: "从新到旧" });
  await newest.click({ trial: true });
  await page.keyboard.press("Tab");
  await expect(newest).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(0);
  await expect(sort).toBeFocused();
});

test.describe("mobile editor menus", () => {
  test.use({ isMobile: true, hasTouch: true });
  test("short viewports can tap the last sort and the first filter item", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await page.goto("/build", { waitUntil: "domcontentloaded" });
    for (const [width, height] of [
      [844, 390],
      [874, 274],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height });
      const sort = page.getByRole("button", { name: /排列/ });
      await sort.tap();
      const last = page.getByRole("menuitem").last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 0.95 });
      await last.tap();
      await expect(last).toBeHidden();
      await page.getByRole("button", { name: /筛选/ }).first().tap();
      const dialog = page.getByRole("dialog", { name: "卡片筛选" });
      const level = dialog.getByRole("combobox", { name: "星级" });
      await level.tap();
      const first = page.getByRole("option").first();
      await expect(first).toBeInViewport({ ratio: 0.95 });
      await first.tap();
      await expect(dialog.locator(".neos-select-selection-item")).toHaveCount(
        1,
      );
      await page.keyboard.press("Escape");
      await dialog.getByRole("button", { name: "取消" }).tap();
      await expect(dialog).toBeHidden();
    }
  });
});

test("a failed local write identifies the deck and preserves the rest of the batch", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  await page.getByTestId("deck-library-add").click();
  await page.getByRole("menuitem", { name: /从本地文件导入/ }).click();
  const dialog = page.getByRole("dialog");
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      if (key === "quota-probe")
        throw new DOMException("Full", "QuotaExceededError");
      return add.call(this, value, key);
    };
  });
  await dialog.locator('input[type="file"]').setInputFiles(
    ["quota-probe.ydk", "survivor.ydk", "empty.ydk"].map((name) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(
        name === "empty.ydk" ? "" : "#main\n89631139\n#extra\n!side",
      ),
    })),
  );
  await dialog.getByRole("button", { name: "上传", exact: true }).click();
  await expect(page.getByText(/无法保存卡组「quota-probe」/)).toBeVisible();
  await expect(page.getByText(/empty\.ydk解析失败/)).toBeVisible();
  await expect(page.getByText("上传成功")).toHaveCount(0);
  await expect(dialog).toBeHidden();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByTestId("deck-library-entry").filter({ hasText: "survivor" }),
  ).toHaveCount(1);
  await expect(
    page.getByTestId("deck-library-entry").filter({ hasText: "quota-probe" }),
  ).toHaveCount(0);
});

test("save uses the shared disabled appearance while loading", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  const save = page.getByTestId("deck-save");
  await expect(save).toBeEnabled();
  const active = await save.evaluate(
    (el) => getComputedStyle(el).backgroundImage,
  );
  await page.evaluate(async () => {
    const { deckDraftStore } = await import("/src/stores/deckDraftStore.ts");
    deckDraftStore.state.loading = true;
  });
  await expect(save).toBeDisabled();
  await expect(save).toHaveCSS("background-image", /repeating-linear-gradient/);
  await expect(save).not.toHaveCSS("background-image", active);
});

async function readSpectatorReplay(page: Page, file: Download) {
  expect(file.suggestedFilename()).toMatch(/\.yrp3d$/);
  return page.evaluate(
    async (bytes) => {
      const { parseYrp3dRecords } = await import("/src/api/ocgcore/replay.ts");
      const { extractReplayDecks } = await import(
        "/src/api/ocgcore/replayDecks.ts"
      );
      const data = Uint8Array.from(bytes).buffer;
      return {
        games: (await extractReplayDecks(data)).map((deck) => deck.game),
        records: parseYrp3dRecords(data)
          .map(({ func }) => func)
          .filter((id) => [4, 5, 231].includes(id)),
      };
    },
    [...(await readFile(await file.path()))],
  );
}

for (const scenario of [
  "disconnect before next result",
  "cancel in non-MC room",
  "save in non-MC room",
  "slow route",
  "cancel after disconnect",
  "ready route",
  "disconnect during save",
]) {
  test(`MC spectator reaches the live game: ${scenario}`, async ({ page }) => {
    const delayed = scenario !== "ready route";
    await mockLobbyResources(page);
    await page.route("**/accounts/authUser", (route) =>
      route.fulfill({ json: { u16Secret: 1 } }),
    );
    await page.routeWebSocket(/tiramisu.*:8923/, (socket) => {
      socket.send(
        JSON.stringify({
          event: "init",
          data: [
            {
              id: "42",
              users: ["Atlas", "Vega"].map((username) => ({
                username,
                avatar: "/neos-assets/neos-emblem.svg",
              })),
            },
          ],
        }),
      );
    });
    const { promise, resolve } = Promise.withResolvers<void>();
    if (delayed)
      await page.route("**/Duel/Main.tsx*", async (route) => {
        await promise;
        await route.continue();
      });
    const start = new YGOProMsgStart().fromPartial({
      playerType: 0x10,
      duelRule: 5,
      startLp0: 8000,
      startLp1: 8000,
      player0: { deckCount: 40, extraCount: 0 },
      player1: { deckCount: 40, extraCount: 0 },
    });
    const game = (msg: YGOProMsgBase) =>
      new YGOProStocGameMsg().fromPartial({ msg }).toFullPayload();
    const draw = (player: number, count = 5) =>
      game(
        new YGOProMsgDraw().fromPartial({
          player,
          count,
          cards: Array(count).fill(0),
        }),
      );
    const turn = (player: number) =>
      game(new YGOProMsgNewTurn().fromPartial({ player }));
    const phase = (phase: number) =>
      game(new YGOProMsgNewPhase().fromPartial({ phase }));
    const win = game(new YGOProMsgWin().fromPartial({ player: 0, type: 4 }));
    const opening = [game(start), draw(0), draw(1), turn(0), phase(4)];
    let server: WebSocketRoute;
    await page.routeWebSocket(/tiramisu.*:8912/, (socket) => {
      server = socket;
      socket.onMessage((bytes) => {
        if (Buffer.from(bytes)[2] !== CTOS_JOIN_GAME) return;
        socket.send(
          Buffer.concat([
            new YGOProStocJoinGame()
              .fromPartial({ info: { mode: 1 } })
              .toFullPayload(),
            new YGOProStocTypeChange().fromPartial({ type: 7 }).toFullPayload(),
            new YGOProStocDuelStart().toFullPayload(),
            ...opening,
          ]),
        );
        if (!delayed)
          socket.send(
            Buffer.concat([
              win,
              new YGOProStocWaitingSide().toFullPayload(),
              ...opening,
            ]),
          );
        socket.send(Buffer.concat([turn(1), phase(4), draw(1, 1)]));
      });
    });
    const login = Buffer.from(
      "id=12345&external_id=12345&username=observer&token=test",
    ).toString("base64");
    const otherRoom = scenario.endsWith("non-MC room");
    if (otherRoom) {
      await page.goto("/match");
      await expect(page.getByTestId("match-deck-select")).toBeVisible();
      await page.evaluate(async () => {
        const { connectSrvpro } = await import("/src/ui/Match/util.ts");
        await connectSrvpro({
          ip: "tiramisu.invalid:8912",
          player: "Observer",
          passWd: "",
        });
      });
    } else {
      await page.goto("/match/?sso=" + encodeURIComponent(login));
      await page.getByRole("button", { name: /MC观战列表/ }).click();
      await page.getByRole("button", { name: /Atlas.*Vega/ }).click();
      await page.getByRole("button", { name: "进入观战" }).click();
    }
    try {
      if (delayed) {
        await expect(page).toHaveURL(/\/waitroom/);
        // Wait until the opening delay has elapsed and the queued turns have been applied.
        // A further live draw arrives before the board can register listeners.
        await page.waitForFunction(async () => {
          const { matStore } = await import("/src/stores/index.ts");
          return matStore.turnCount === 2;
        });
        server!.send(Buffer.concat([draw(0, 1), phase(8)]));
        await page.waitForFunction(
          async () => {
            const { matStore } = await import("/src/stores/index.ts");
            const { ygopro } = await import("/src/api/index.ts");
            return (
              matStore.phase.currentPhase ===
              ygopro.StocGameMessage.MsgNewPhase.PhaseType.BATTLE_START
            );
          },
          undefined,
          { timeout: 5000 },
        );
      }
    } finally {
      resolve();
    }
    const status = page.getByTestId("duel-phase-turn");
    await expect(status).toHaveText("TURN 2", { timeout: 9000 });
    await expect(page.locator('[data-card-zone="HAND"]')).toHaveCount(
      delayed ? 12 : 11,
    );
    await expect(page.getByTestId("duel-end-modal")).toBeHidden();
    server!.send(Buffer.concat([turn(0), phase(1), draw(0, 1)]));
    await expect(status).toHaveText("TURN 3");
    await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
      "data-current-phase",
      "draw",
    );
    await expect(page.locator('[data-card-zone="HAND"]')).toHaveCount(
      delayed ? 13 : 12,
    );
    if (!delayed) {
      // A burst on an already mounted board may be batched into one render.
      const hand = page.locator(
        '[data-card-zone="HAND"][data-card-controller="0"]',
      );
      await expect(hand).toHaveCount(6);
      const damage = (value: number) =>
        game(new YGOProMsgDamage().fromPartial({ player: 0, value }));
      const trace = await page.evaluateHandle(() => {
        const deckSelector =
          '[data-card-zone="DECK"][data-card-controller="1"][data-card-sequence="33"]';
        const deckX = () => {
          const card = document.querySelector(deckSelector);
          return card
            ? new DOMMatrix(getComputedStyle(card).transform).e
            : undefined;
        };
        const initial = deckX();
        const history: number[] = [];
        const positions: number[] = [];
        const live: number[] = [];
        let frame = 0;
        const sample = () => {
          const life = document.querySelector('[data-target-life="7000"]');
          if (life) {
            history.push(Number(life.textContent));
            const x = deckX();
            if (x !== undefined) positions.push(x);
          }
          const next = document.querySelector('[data-target-life="6500"]');
          if (next) live.push(Number(next.textContent));
          frame = requestAnimationFrame(sample);
        };
        sample();
        return () => {
          cancelAnimationFrame(frame);
          return { initial, positions, history, live };
        };
      });
      server!.send(
        Buffer.concat([phase(2), draw(0, 1), damage(1000), phase(4)]),
      );
      await expect(hand).toHaveCount(7);
      // The new last card must join the fan and the old middle card must recenter.
      await expect
        .poll(() =>
          hand.evaluateAll((cards) => {
            const x = cards
              .sort(
                (a, b) =>
                  Number(a.getAttribute("data-card-sequence")) -
                  Number(b.getAttribute("data-card-sequence")),
              )
              .map((card) => new DOMMatrix(getComputedStyle(card).transform).e);
            return (
              x.length === 7 &&
              Math.abs(x[3]) < 1 &&
              Math.abs(x[0] + x[6]) < 1 &&
              x.every((v, i) => !i || v > x[i - 1])
            );
          }),
        )
        .toBe(true);
      await expect(page.locator('[data-target-life="7000"]')).toHaveText(
        "7000",
      );
      await page.evaluate(() => new Promise(requestAnimationFrame));
      server!.send(Buffer.from(damage(500)));
      await expect(page.locator('[data-target-life="6500"]')).toHaveText(
        "6500",
      );
      const samples = await trace.evaluate((stop) => stop());
      expect(samples.history.length).toBeGreaterThan(0);
      expect(samples.history.every((value) => value === 7000)).toBe(true);
      expect(samples.positions.length).toBeGreaterThan(0);
      expect(new Set(samples.positions)).toEqual(new Set([samples.initial]));
      expect(samples.live.some((value) => value < 7000 && value > 6500)).toBe(
        true,
      );
    }
    server!.send(Buffer.from(win));
    await expect(page.getByTestId("duel-end-modal")).toBeVisible();
    if (delayed) {
      const save = page.getByRole("dialog").locator("button.neos-btn-primary");
      await save.click();
      await expect(save).toHaveClass(/loading/);
      const cancelAfterClose = async () => {
        await page.waitForFunction(async () => {
          const { getUIContainer } = await import("/src/container/compat.ts");
          return getUIContainer().conn.isClosed();
        });
        await page.getByRole("button", { name: "不保存" }).click();
      };
      if (otherRoom || scenario === "disconnect before next result") {
        const fullSave =
          scenario === "save in non-MC room"
            ? page.waitForEvent("download", { timeout: 8000 })
            : undefined;
        server!.send(Buffer.concat(otherRoom ? [...opening, win] : opening));
        await server!.close();
        if (fullSave) {
          const match = await readSpectatorReplay(page, await fullSave);
          expect(match.records).toEqual([4, 5, 4, 5]);
        } else await cancelAfterClose();
        await expect(page.getByTestId("match-deck-select")).toBeVisible();
        return;
      }
      const replay = Buffer.from(
        new YGOProStocReplay()
          .fromPayload(serverReplayPayload(false))
          .toFullPayload(),
      );
      const lateDecks = scenario === "slow route";
      const cancel = scenario === "cancel after disconnect";
      const downloaded = cancel
        ? undefined
        : page.waitForEvent("download", { timeout: 8000 });
      // The server replay belongs to the last completed game. An earlier
      // game may have no server replay at all.
      server!.send(
        Buffer.concat([
          ...opening,
          ...(lateDecks ? [replay, win] : [win, replay]),
        ]),
      );
      await server!.close();
      if (downloaded) {
        const saved = await readSpectatorReplay(page, await downloaded);
        expect(saved.records).toEqual(lateDecks ? [4, 5, 231] : [4, 5]);
        expect(saved.games).toEqual(lateDecks ? [1, 1] : []);
      } else {
        await cancelAfterClose();
      }
      await expect(status).toHaveText("TURN 1");
      await expect(page.getByTestId("duel-end-modal")).toBeVisible();
      await expect(save).not.toHaveClass(/loading/);
      const full = page.waitForEvent("download");
      await save.click();
      const match = await readSpectatorReplay(page, await full);
      expect(match.records).toEqual(
        lateDecks ? [4, 5, 231, 4, 5] : [4, 5, 4, 5, 231],
      );
      expect(match.games).toEqual(lateDecks ? [1, 1] : [2, 2]);
    } else {
      // A later game can still arrive after the display reached the socket tail.
      server!.send(
        Buffer.concat([
          new YGOProStocWaitingSide().toFullPayload(),
          ...opening,
        ]),
      );
      await expect(page.getByTestId("duel-end-modal")).toBeHidden();
      await expect(status).toHaveText("TURN 1");
      await expect(page.locator('[data-card-zone="HAND"]')).toHaveCount(10);
    }
  });
}
