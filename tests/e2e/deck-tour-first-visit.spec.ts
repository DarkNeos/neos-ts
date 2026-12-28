import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

const start = (page: Page) => page.getByRole("button", { name: "组卡引导" });
const first = (page: Page) => page.getByText("第 1 步，共 10 步");
const title = (page: Page) => page.locator("#tour-title");

async function expectQuietEditor(page: Page) {
  await expect(start(page)).toBeEnabled();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await expect(page.getByTestId("deck-search-input")).toBeVisible();
  await expect(start(page)).toHaveAttribute("aria-expanded", "false");
  await expect(title(page)).toHaveCount(0);
}

test.describe("first visit on a phone", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test("waits for the opening curtain before showing or remembering the tour", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const now = Date.now();
    await page.clock.install({ time: now });
    await page.clock.pauseAt(now + 1000);
    await page.goto("/build", { waitUntil: "domcontentloaded" });
    await expect(title(page)).toBeAttached();
    await page.clock.runFor(100);
    await expect(page.getByTestId("site-entrance")).toBeVisible();
    await expect(first(page)).toBeHidden();
    const seen = () =>
      page.evaluate(() => localStorage.getItem("neos.deckTour.seen"));
    expect(await seen()).toBeNull();
    await page.clock.resume();
    await expect(first(page)).toBeVisible();
    await expect(page.getByTestId("site-entrance")).toBeHidden();
    expect(await seen()).not.toBeNull();
  });

  test("keeps the search field and both controls accessible with 220px above the keyboard", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await page.goto("/build");
    await expect(first(page)).toBeVisible();
    const field = page.getByTestId("deck-search-input");
    await field.evaluate((input) => {
      const viewport = window.visualViewport!;
      const rect = input.getBoundingClientRect();
      Object.defineProperties(viewport, {
        height: { value: 220 },
        offsetTop: { value: rect.top + rect.height / 2 - 110 },
      });
      viewport.dispatchEvent(new Event("resize"));
    });
    const panel = page.locator('[aria-labelledby="tour-title"]');
    await expect(panel).toHaveAttribute("data-tight", "true");
    await expect
      .poll(async () => {
        const a = (await field.boundingBox())!;
        const b = (await panel.boundingBox())!;
        return b.y + b.height <= a.y || b.y >= a.y + a.height;
      })
      .toBe(true);
    await field.tap();
    await expect(field).toBeFocused();
    await page.getByRole("button", { name: "关闭引导" }).tap({ trial: true });
    await page.getByRole("button", { name: "下一步" }).tap();
    await expect(title(page)).toHaveText("添加卡");
  });

  test("keeps the environment menu usable on the first tour and continues to filters", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    // The historical database is a local Vite asset, not a lobby fixture.
    await page.route("**/1103/zh-CN.cdb", (route) => route.continue());
    await page.goto("/build");
    const next = page.getByRole("button", { name: "下一步" });
    for (let i = 1; i < 6; i++) await next.tap();
    await expect(title(page)).toHaveText("切换环境");
    await expect(page.getByText("第 6 步，共 10 步")).toBeVisible();
    const environment = page.getByTestId("deck-environment-select");
    await expect(environment).toHaveText("OCG");
    await expect(environment).toBeInViewport();
    await environment.tap();
    const options = page.getByRole("option");
    await expect(options).toHaveText(["OCG", "TCG", "408", "1103"]);
    for (const option of await options.all()) await option.tap({ trial: true });
    await page.getByRole("option", { name: "1103", exact: true }).tap();
    await expect(page.getByTestId("banlist-select")).toContainText("2011.3.1");
    await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
    await next.tap();
    await expect(title(page)).toHaveText("筛选卡片");
    await page.getByRole("button", { name: "关闭引导" }).tap();
    await expect(environment).toHaveText("1103");
  });

  test("opens on entry once, stays closed after dismissal and can restart from the header", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await page.goto("/build");
    await expect(first(page)).toBeInViewport();
    await expect(page.getByTestId("deck-search-input")).toBeInViewport();
    await page.getByRole("button", { name: "下一步" }).tap();
    await expect(title(page)).toHaveText("添加卡");
    await page.getByRole("button", { name: "关闭引导" }).tap();
    await page.reload();
    await expectQuietEditor(page);
    await start(page).tap();
    await expect(first(page)).toBeInViewport();
    await expect(title(page)).toHaveText("搜卡");
    for (let i = 1; i < 10; i++)
      await page.getByRole("button", { name: "下一步" }).tap();
    await page.getByRole("button", { name: "完成", exact: true }).tap();
    await page.reload();
    await expectQuietEditor(page);
  });
});

test("waits for the database and remembers a visible tour even when reloading mid-step", async ({
  page,
}) => {
  await mockLobbyResources(page);
  let resume!: () => void;
  const ready = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route(/\.cdb(?:\?.*)?$/, async (route) => {
    await ready;
    await route.fallback();
  });
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  try {
    await expect(start(page)).toBeDisabled();
    await expect(title(page)).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("neos.deckTour.seen")),
    ).toBeNull();
  } finally {
    resume();
  }
  await expect(first(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "下一步" })).toBeFocused();
  await page.reload();
  await expectQuietEditor(page);
  await start(page).click();
  await expect(first(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(start(page)).toBeFocused();
});

test("cancels a pending automatic start if another tab has shown the tour", async ({
  page,
  context,
}) => {
  await mockLobbyResources(page);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  await expect(title(page)).toBeAttached();
  await expect(first(page)).toBeHidden();
  const other = await context.newPage();
  await mockLobbyResources(other);
  await other.emulateMedia({ reducedMotion: "reduce" });
  await other.goto("/build");
  await expect(title(other)).toBeAttached();
  await page.clock.runFor(100);
  await expect(first(other)).toBeVisible();
  await other.close();
  await page.clock.resume();
  await expect(page.getByTestId("site-entrance")).toBeHidden();
  await expectQuietEditor(page);
  await expect(start(page)).not.toBeFocused();
  await start(page).click();
  await expect(first(page)).toBeVisible();
});

test("tracks a resized search field without a DOM change", async ({ page }) => {
  await mockLobbyResources(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/build");
  await expect(first(page)).toBeVisible();
  const target = page.locator(
    '[data-tour="query"] > .neos-input-affix-wrapper',
  );
  const highlight = page.getByTestId("tour-highlight");
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const width = (await target.boundingBox())!.width - 64;
  await target.evaluate((_, next) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      `[data-tour="query"] > .neos-input-affix-wrapper { max-width: ${next}px !important; }`,
    );
    document.adoptedStyleSheets.push(sheet);
  }, width);
  await expect
    .poll(async () => Math.abs((await target.boundingBox())!.width - width))
    .toBeLessThan(1);
  await expect
    .poll(
      async () => Math.abs((await highlight.boundingBox())!.width - width - 6),
      { timeout: 3500 },
    )
    .toBeLessThan(1);
});

test("keeps the search field focused when Escape cancels IME composition", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/build");
  await expect(first(page)).toBeVisible();
  const field = page.getByTestId("deck-search-input");
  await field.click();
  await field.dispatchEvent("keydown", { key: "Escape", isComposing: true });
  await expect(field).toBeFocused();
  await expect(first(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(start(page)).toBeFocused();
  await expect(title(page)).toHaveCount(0);
});

test("keeps the draft and skips a second automatic start when returning from the lobby", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.goto("/match");
  const edit = page.getByRole("button", { name: /卡组编辑/ });
  await edit.click();
  await expect(first(page)).toBeVisible();
  await expect(page.getByTestId("route-veil")).toBeHidden();
  await page.getByRole("button", { name: "关闭引导" }).click();
  const name = page.getByPlaceholder("请输入卡组名字");
  await name.fill("第一次组卡");
  await page.goBack();
  await edit.click();
  await expectQuietEditor(page);
  await expect(name).toHaveValue("第一次组卡");
  await start(page).click();
  await expect(first(page)).toBeVisible();
  await expect(name).toHaveValue("第一次组卡");
});

test("uses the current tab when the persistent preference cannot be saved", async ({
  page,
}) => {
  await mockLobbyResources(page);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === "neos.deckTour.seen")
        throw new DOMException("Denied", "SecurityError");
      write.call(this, key, value);
    };
  });
  await page.goto("/build");
  await expect(first(page)).toBeVisible();
  await page.reload();
  await expectQuietEditor(page);
  await start(page).click();
  await expect(first(page)).toBeVisible();
});
