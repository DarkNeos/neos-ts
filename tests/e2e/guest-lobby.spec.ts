import { expect, type Page, test } from "@playwright/test";

import { returningDeckEditor } from "./helpers/deckTour";
import {
  mockLobbyResources,
  mockLobbySignIn,
  returningLobby,
} from "./helpers/lobbyResources";

test.beforeEach(returningDeckEditor);
test.beforeEach(returningLobby);

const prompt = (page: Page) => page.getByRole("dialog", { name: "需要登录" });
const picker = (page: Page) => page.getByTestId("match-deck-select");
const nameInput = (page: Page) => page.getByPlaceholder("请输入卡组名字");

async function watchGuestRequests(page: Page) {
  await mockLobbyResources(page);
  const requests: string[] = [];
  await page.route(
    /\/api\/mdpro3\/|\/accounts\/authUser|\/ygopro\/match|\/signin\?/,
    (route) => {
      const path = new URL(route.request().url()).pathname;
      if (
        path === "/api/mdpro3/deck/list" &&
        route.request().method() === "GET"
      )
        return route.fallback();
      requests.push(path);
      return route.abort();
    },
  );
  return requests;
}

async function dismiss(page: Page, reason: RegExp) {
  const dialog = prompt(page);
  await expect(dialog).toContainText(reason);
  await expect(dialog.getByRole("button", { name: "去登录" })).toBeVisible();
  await expect(page.locator(".neos-modal-mask:visible")).toHaveCount(1);
  await dialog.getByRole("button", { name: "暂不登录" }).click();
  await expect(dialog).toBeHidden();
}

test("guests can enter from home and reload either route", async ({ page }) => {
  const requests = await watchGuestRequests(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("button", { name: "开始游戏" });
  await expect(start).toBeVisible();
  expect(
    await start.evaluate((button) =>
      getComputedStyle(button.parentElement!, "::before").content,
    ),
  ).toBe("none");
  await start.click();
  await expect(picker(page)).toBeVisible();
  await page.getByRole("link", { name: "主页" }).click();
  await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
  await page.getByRole("link", { name: "组卡" }).click();
  await expect(nameInput(page)).toBeVisible();
  for (const [route, control] of [
    ["/match", picker(page)],
    ["/build", nameInput(page)],
  ] as const) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(control).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(control).toBeVisible();
    await expect(page).toHaveURL(route);
    await expect(prompt(page)).toHaveCount(0);
  }
  expect(requests).toEqual([]);
});

test("going back from a matchmaking prompt leaves home usable", async ({
  page,
}) => {
  const requests = await watchGuestRequests(page);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const start = page.getByRole("button", { name: "开始游戏" });
  await start.click();
  await page.getByRole("button", { name: "MC竞技匹配" }).click();
  await expect(prompt(page)).toBeVisible();
  await page.goBack();
  await expect(start).toBeVisible();
  await expect(prompt(page)).toHaveCount(0);
  await start.click();
  await expect(picker(page)).toBeVisible();
  expect(requests).toEqual([]);
});

test("an empty library never selects the guest cloud action", async ({
  page,
}) => {
  const requests = await watchGuestRequests(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  await expect(nameInput(page)).toHaveValue("Drytron");
  for (const name of ["Hero", "Sky Striker Ace", "Drytron"]) {
    const row = page.locator(`[data-entry-id="local:${name}"]`);
    await row.getByRole("button", { name: "卡组操作" }).click();
    await page.getByRole("menuitem", { name: /删除本地卡组$/ }).click();
    await expect(row).toHaveCount(0);
  }
  await page.getByRole("link", { name: "匹配", exact: true }).click();
  await expect(picker(page)).toContainText("选择卡组");
  for (let attempt = 0; attempt < 2; attempt++) {
    await picker(page).click();
    await page.getByRole("option", { name: "我的云卡组" }).click();
    await dismiss(page, /云卡组/);
    await expect(picker(page)).toContainText("选择卡组");
  }
  expect(requests).toEqual([]);
});

test("guest cloud and queue prompts preserve edits and the selected local deck", async ({
  page,
}) => {
  const requests = await watchGuestRequests(page);
  await page.goto("/build", { waitUntil: "domcontentloaded" });
  await expect(nameInput(page)).toHaveValue("Drytron");
  await page.getByTestId("deck-library-add").click();
  await page.getByRole("menuitem", { name: /新建卡组/ }).click();
  await expect(nameInput(page)).not.toHaveValue("Drytron");
  const name = "本地青眼";
  await nameInput(page).fill(name);
  const search = page.getByTestId("deck-search-input");
  await search.fill("青眼白龙");
  await search.press("Enter");
  await page
    .locator('[data-card-source="search"][data-card-code="89631139"]')
    .click({ button: "right" });
  const card = page.locator(
    '[data-card-source="main"][data-card-code="89631139"]',
  );
  await expect(card).toHaveCount(1);
  await expect(prompt(page)).toHaveCount(0);
  for (const label of [/我的云卡组/, /刷新云卡组/, /发布到卡组广场/]) {
    await page.getByRole("button", { name: label }).click();
    await dismiss(page, /云卡组/);
  }
  await page
    .locator('[data-selected="true"][data-entry-id]')
    .getByRole("button", { name: "卡组操作" })
    .click();
  await page.getByRole("menuitem", { name: /发布到卡组广场/ }).click();
  await dismiss(page, /云卡组/);
  await page.getByRole("button", { name: "卡组广场", exact: true }).click();
  const scope = page.getByTestId("mdpro-deck-scope");
  await scope.click();
  await page.getByRole("option", { name: "只显示我上传的卡组" }).click();
  await dismiss(page, /云卡组/);
  await expect(scope).toContainText("全部");
  await expect(nameInput(page)).toHaveValue(name);
  await expect(card).toHaveCount(1);
  await expect(page.getByTestId("deck-save-status")).toHaveText("未保存的修改");
  await page.getByRole("button", { name: "保存到本地" }).click();
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
  await page.getByRole("link", { name: "匹配", exact: true }).click();
  await expect(picker(page)).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  for (const deck of ["Hero", name]) {
    await picker(page).click();
    await page.getByRole("option", { name: deck, exact: true }).click();
    await expect(picker(page)).toContainText(deck);
  }
  const preview = page.getByRole("region", { name: "当前出战卡组" });
  await expect(preview.locator("dd")).toHaveText(["1", "0", "0"]);
  await picker(page).click();
  await page.getByRole("option", { name: "我的云卡组" }).click();
  await dismiss(page, /云卡组/);
  for (const mode of ["MC竞技匹配", "MC娱乐匹配"]) {
    const queue = page.getByRole("button", { name: mode });
    await queue.click();
    await dismiss(page, /MC 匹配/);
    await expect(queue).toBeFocused();
    await expect(picker(page)).toContainText(name);
    await expect(preview.getByRole("heading")).toHaveText(name);
  }
  await page.getByRole("button", { name: "卡组编辑" }).click();
  await expect(nameInput(page)).toHaveValue(name);
  await expect(card).toHaveCount(1);
  expect(requests).toEqual([]);
});

for (const [arena, mode] of [
  ["athletic", "MC竞技匹配"],
  ["entertain", "MC娱乐匹配"],
]) {
  test(`sign-in from a prompt enables personal decks and ${arena} matchmaking`, async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await mockLobbySignIn(page);
    const queues: string[] = [];
    await page.route("**/api/mdpro3/sync/12345/nodel", (route) =>
      route.fulfill({
        json: {
          code: 0,
          data: [
            {
              deckId: "owned",
              deckName: "云端青眼",
              userId: 12345,
              deckContributor: "lobby-test",
              deckYdk: "#main\n89631139\n#extra\n!side\n",
            },
          ],
        },
      }),
    );
    await page.route("**/accounts/authUser", (route) =>
      route.fulfill({ json: { u16Secret: 123 } }),
    );
    await page.route("**/ygopro/match?*", (route) => {
      queues.push(new URL(route.request().url()).searchParams.get("arena")!);
      return route.fulfill({
        json: { address: "room.test", port: 7210, password: "fixture" },
      });
    });
    const connected = Promise.withResolvers<void>();
    await page.routeWebSocket(/room\.test:7211/, () => connected.resolve());
    const queue = page.getByRole("button", { name: mode });
    if (arena === "athletic") {
      await page.goto("/build", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /我的云卡组/ }).click();
    } else {
      await page.goto("/match", { waitUntil: "domcontentloaded" });
      await queue.click();
    }
    await prompt(page).getByRole("button", { name: "去登录" }).click();
    await expect(page).toHaveURL(/\/match\/\?sso=/);
    await picker(page).click();
    await page.getByRole("option", { name: "云端青眼" }).click();
    await expect(picker(page)).toContainText("云端青眼");
    expect(queues).toEqual([]);
    await queue.click();
    await connected.promise;
    expect(queues).toEqual([arena]);
    await expect(prompt(page)).toHaveCount(0);
  });
}

test.describe("phone guest navigation", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("after logout the phone menu still opens both pages", async ({
    page,
  }) => {
    await mockLobbyResources(page);
    await mockLobbySignIn(page);
    await page.route("https://accounts.moecube.com/signout?*", (route) =>
      route.fulfill({
        status: 302,
        headers: {
          location: new URL(route.request().url()).searchParams.get(
            "redirect",
          )!,
        },
      }),
    );
    const account = page.getByRole("button", { name: "账号菜单" });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await account.tap();
    await page.getByRole("menuitem", { name: "登录萌卡" }).tap();
    await expect(picker(page)).toBeVisible();
    await account.tap();
    await page.getByRole("menuitem", { name: "退出登录" }).tap();
    await expect(page).toHaveURL(/\/match\/$/);
    const navigate = async (name: string) => {
      await page.getByRole("button", { name: "导航菜单" }).tap();
      await page.getByRole("menuitem", { name }).tap();
    };
    await navigate("主页");
    await expect(page.getByRole("button", { name: "开始游戏" })).toBeVisible();
    await navigate("组卡");
    await expect(nameInput(page)).toBeVisible();
    await page.getByRole("button", { name: "发布到卡组广场" }).tap();
    await prompt(page).getByRole("button", { name: "关闭" }).tap();
    await expect(prompt(page)).toBeHidden();
    await navigate("匹配");
    await picker(page).tap();
    await page.getByRole("option", { name: "我的云卡组" }).tap();
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page).locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toBeHidden();
    await expect(picker(page)).toBeVisible();
  });
});
