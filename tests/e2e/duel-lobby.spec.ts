import { expect, test } from "@playwright/test";

import { localReplayResources } from "../helpers/localReplayResources";

test("sign-in returns to the lobby and both home actions work after reload", async ({
  page,
}) => {
  const { databases } = await localReplayResources();
  await page.route("**/version.txt", (route) => route.fulfill({ body: "1" }));
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: Buffer.from(
        route.request().url().includes("test-release")
          ? databases.preRelease
          : databases.release,
      ),
    }),
  );
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/mdpro3/**", (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: route.request().url().includes("/deck/list")
          ? { records: [], total: 0 }
          : [],
      },
    }),
  );

  // Simulate the provider returning a test identity through the regular SSO callback.
  const user = new URLSearchParams({
    id: "12345",
    external_id: "12345",
    username: "lobby-test",
    name: "Lobby test",
  });
  await page.route("https://accounts.moecube.com/signin?*", async (route) => {
    const payload = new URL(route.request().url()).searchParams.get("sso")!;
    const callback = new URL(
      new URLSearchParams(Buffer.from(payload, "base64").toString()).get(
        "return_sso_url",
      )!,
    );
    expect(callback.origin).toBe(new URL(page.url()).origin);
    expect(callback.pathname).toBe("/match/");
    callback.searchParams.set(
      "sso",
      Buffer.from(user.toString()).toString("base64"),
    );
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "登录游戏" }).click();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await page.getByRole("link", { name: "主页" }).click();
  await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "开始游戏" }).click();
  await expect(page).toHaveURL(/\/match$/);
  await expect(page.getByRole("button", { name: /MC竞技匹配/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /MC娱乐匹配/ })).toBeVisible();
  await page.getByTestId("match-deck-select").click();
  await page
    .locator(".ant-select-item-option")
    .filter({ hasText: "Hero" })
    .click();
  await expect(page.getByTestId("match-deck-select")).toContainText("Hero");
  await expect(page.locator(".ant-select-dropdown:visible")).toHaveCount(0);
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

test("falls back for a removed language and offers the three supported choices", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("language") === null) {
      localStorage.setItem("language", "pt");
    }
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const rail = page.getByRole("navigation");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(rail.getByRole("link", { name: "主页" })).toBeAttached();
  await page.evaluate(async () => {
    const { openSettingPanel } = await import("/src/ui/Setting/index.tsx");
    openSettingPanel({ defaultKey: "language" });
  });
  const choices = page.getByRole("dialog").getByRole("radio");
  await expect(choices).toHaveCount(3);
  await expect(choices.nth(0)).toHaveAccessibleName(/简体中文$/);
  await expect(choices.nth(1)).toHaveAccessibleName(/English$/);
  await expect(choices.nth(2)).toHaveAccessibleName(/Português do Brasil$/);
  await expect(choices.nth(0)).toBeChecked();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("language")))
    .toBe("cn");
  await page
    .getByRole("dialog")
    .getByText("Português do Brasil", { exact: true })
    .click();
  await expect(
    rail.getByRole("link", { name: "Página Inicial" }),
  ).toBeAttached();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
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
      .getByRole("button", { name: "Close" })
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
