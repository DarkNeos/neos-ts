import { devices, expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

const portrait = { width: 390, height: 664 };
const landscape = { width: 734, height: 320 };
const guide = (page: Page) =>
  page.getByRole("dialog", { name: "添加到主屏幕，全屏畅玩" });

const fullscreen = (page: Page) =>
  page.getByRole("button", { name: "全屏", exact: true });

async function navigateHome(page: Page) {
  await page.getByRole("button", { name: "导航菜单" }).tap();
  await page.getByRole("menuitem", { name: "主页" }).tap();
  await expect(page.getByRole("button", { name: "登录游戏" })).toBeEnabled();
}

test.use({
  viewport: portrait,
  userAgent: devices["iPhone 15"].userAgent,
  hasTouch: true,
  isMobile: true,
});
test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
});

test("remembers the first display even on reload and restarts from the header", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  await expect(dialog).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "登录游戏" })).toBeEnabled();
  await expect(dialog).toHaveCount(0);

  for (const size of [portrait, landscape, { width: 320, height: 480 }]) {
    await page.setViewportSize(size);
    await expect(fullscreen(page)).toBeInViewport({ ratio: 1 });
    await fullscreen(page).tap();
    await expect(dialog.getByText("演示 1 / 3")).toBeVisible();
    await dialog.getByRole("button", { name: "下一步", exact: true }).tap();
    await expect(dialog.getByText("演示 2 / 3")).toBeVisible();
    await dialog.getByRole("button", { name: "关闭" }).tap();
    await expect(dialog).toBeHidden();
  }
});

test("does not auto-open in the lobby and returns to a quiet home after dismissal", async ({
  page,
}) => {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  const dialog = guide(page);
  await expect(dialog).toHaveCount(0);
  await navigateHome(page);
  await dialog.getByRole("button", { name: "关闭" }).tap();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await navigateHome(page);
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "账号菜单" }).tap();
  await page.getByRole("menuitem", { name: "全屏" }).tap();
  await expect(dialog.getByText("演示 1 / 3")).toBeVisible();
});

test("the iPad rail reopens a completed guide", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  for (const action of ["下一步", "下一步", "知道了"]) {
    await dialog.getByRole("button", { name: action, exact: true }).tap();
  }
  await expect(dialog).toBeHidden();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "登录游戏" })).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  await fullscreen(page).tap();
  await expect(dialog.getByText("演示 1 / 3")).toBeVisible();
});

test("keeps manual replay available if the guide preference cannot be saved", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "neos.homeScreenGuide.seen")
        throw new DOMException("Quota", "QuotaExceededError");
      save.call(this, key, value);
    };
  });
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await navigateHome(page);
  const dialog = guide(page);
  await dialog.getByRole("button", { name: "关闭" }).tap();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await navigateHome(page);
  await expect(dialog).toHaveCount(0);
  await fullscreen(page).tap();
  await expect(dialog.getByText("演示 1 / 3")).toBeVisible();
});

test("shows a single anchored example, preserving each step through rotation", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  const target = dialog.getByRole("button", { name: /示意/ });
  const pointer = dialog.getByTestId("guide-pointer");
  const names = ["共享", "添加到主屏幕", "添加"];

  for (const [index, name] of names.entries()) {
    await expect(target).toHaveCount(1);
    const action = index === 2 ? "知道了" : "下一步";
    await expect(target).toHaveAccessibleName(name + "示意，" + action);
    const next = dialog.getByRole("button", { name: action, exact: true });
    for (const size of [portrait, landscape, portrait]) {
      await page.setViewportSize(size);
      await expect(dialog.getByText(`演示 ${index + 1} / 3`)).toBeVisible();
      for (const control of [dialog, pointer, target, next]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      const a = (await pointer.boundingBox())!;
      const b = (await target.boundingBox())!;
      expect(Math.abs(a.x + a.width / 2 - b.x - b.width / 2)).toBeLessThan(2);
      const below = index === 0 && size === portrait;
      const gap = below ? b.y - a.y - a.height : a.y - b.y - b.height;
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThan(16);
    }
    if (index === 1) await target.tap();
    else await next.tap();
  }
  await expect(dialog).toBeHidden();
});

test("goes back to Share, then dismisses mid-tour and restores sign-in", async ({
  page,
}) => {
  await page.route("https://accounts.moecube.com/signin?*", (route) =>
    route.fulfill({ body: "Sign in" }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  const back = dialog.getByRole("button", { name: "上一步" });
  const example = dialog.getByRole("button", { name: /示意/ });
  await example.tap();
  await example.tap();
  await expect(dialog.getByRole("heading")).toHaveText("确认添加");
  await back.tap();
  await expect(dialog.getByRole("heading")).toHaveText("添加到主屏幕");
  await back.tap();
  await expect(back).toHaveCount(0);
  await expect(dialog.getByRole("heading")).toHaveText(
    "添加到主屏幕，全屏畅玩",
  );
  await dialog.getByRole("button", { name: "下一步", exact: true }).tap();
  await dialog.getByRole("button", { name: "关闭" }).tap();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "登录游戏" }).tap();
  await expect(page).toHaveURL(/^https:\/\/accounts\.moecube\.com\/signin\?/);
});

test("dismisses in landscape for a signed-in player and stays off the lobby", async ({
  page,
}) => {
  await page.setViewportSize(landscape);
  const login = Buffer.from(
    "id=12345&username=lobby-test&name=Preview",
  ).toString("base64");
  await page.goto("/?sso=" + encodeURIComponent(login), {
    waitUntil: "domcontentloaded",
  });
  await expect(guide(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "开始游戏" }).tap();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
});

for (const mode of ["navigator", "display-mode", "chrome"]) {
  test(`skips the guide for ${mode}`, async ({ page }) => {
    await page.addInitScript((mode) => {
      if (mode === "navigator")
        Object.defineProperty(navigator, "standalone", { value: true });
      if (mode === "display-mode") {
        const matchMedia = window.matchMedia.bind(window);
        window.matchMedia = (query) =>
          matchMedia(query === "(display-mode: standalone)" ? "all" : query);
      }
      if (mode === "chrome")
        Object.defineProperty(navigator, "userAgent", {
          value: navigator.userAgent.replace("Version/", "CriOS/"),
        });
    }, mode);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("button", { name: "登录游戏" })).toBeEnabled();
    await expect(guide(page)).toHaveCount(0);
    await expect(fullscreen(page)).toHaveCount(0);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("neos.homeScreenGuide.seen"),
      ),
    ).toBeNull();
  });
}

test("retains native fullscreen on desktop browsers", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript((userAgent) => {
    Object.defineProperty(navigator, "userAgent", { value: userAgent });
    Element.prototype.requestFullscreen = async function () {
      this.setAttribute("data-requested-fullscreen", "true");
    };
  }, devices["Desktop Chrome"].userAgent);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await fullscreen(page).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-requested-fullscreen",
    "true",
  );
  await expect(guide(page)).toHaveCount(0);
});

test("keeps all controls reachable on short phones", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  const example = dialog.getByRole("button", { name: /示意/ });
  for (let i = 0; i < 3; i++) {
    for (const size of [
      { width: 320, height: 480 },
      { width: 568, height: 260 },
    ]) {
      await page.setViewportSize(size);
      await expect(dialog).toBeInViewport({ ratio: 1 });
      for (const button of await dialog.getByRole("button").all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
    }
    await example.tap();
  }
  await expect(dialog).toBeHidden();
});
