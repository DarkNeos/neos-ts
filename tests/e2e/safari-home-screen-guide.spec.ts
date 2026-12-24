import { devices, expect, type Page, test } from "@playwright/test";

import { mockLobbyResources } from "./helpers/lobbyResources";

const portrait = { width: 390, height: 664 };
const landscape = { width: 734, height: 320 };
const guide = (page: Page) =>
  page.getByRole("dialog", { name: "将 Neos 添加到主屏幕" });

test.use({
  viewport: portrait,
  userAgent: devices["iPhone 15"].userAgent,
  hasTouch: true,
  isMobile: true,
});
test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
});

test("keeps all three targets visible through rotation and restores sign-in on close", async ({
  page,
}) => {
  await page.route("https://accounts.moecube.com/signin?*", (route) =>
    route.fulfill({ body: "Sign in" }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  const steps = dialog.getByRole("list").getByRole("listitem");
  await expect(steps.locator("strong")).toHaveText([
    "打开分享菜单",
    "添加到主屏幕",
    "确认添加",
  ]);
  const close = dialog.getByRole("button", { name: "关闭" });
  for (const size of [portrait, landscape, portrait]) {
    await page.setViewportSize(size);
    for (const control of [
      close,
      dialog.getByRole("button", { name: "知道了" }),
      ...(await steps.all()),
    ])
      await expect(control).toBeInViewport({ ratio: 1 });
    for (const step of await steps.all()) {
      const arrow = step.locator(".anticon-arrow-right");
      const target = arrow.locator("+ span");
      await expect(target).toBeInViewport({ ratio: 1 });
      const a = (await arrow.boundingBox())!;
      const b = (await target.boundingBox())!;
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(
        2,
      );
    }
  }
  await close.tap();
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
  await guide(page).getByRole("button", { name: "知道了" }).tap();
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
  });
}

test("keeps close and the last instruction visible on short phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = guide(page);
  const close = dialog.getByRole("button", { name: "关闭" });
  const last = dialog.getByRole("listitem").last();
  await expect(last).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 568, height: 260 });
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.tap();
  await expect(dialog).toBeHidden();
});
