import { expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

const start = (page: Page) => page.getByRole("button", { name: "组卡引导" });
const first = (page: Page) => page.getByText("第 1 步，共 9 步");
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
    for (let i = 1; i < 9; i++)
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
