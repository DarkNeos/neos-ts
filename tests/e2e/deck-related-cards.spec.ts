import { expect, type Locator, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { pool408Table, pool408Url } from "../helpers/pool408";
import { returningDeckEditor } from "./helpers/deckTour";

const blue = 89631139;
const ultimate = 23995346;
const legend = 79814787;
const ancients = 71039903;
const army = 32807846;
const draft = {
  deckName: "相关卡片测试",
  main: [blue, army],
  extra: [],
  side: [],
};
const card = (page: Page, id: number, zone = "search") =>
  page.locator(`[data-card-source="${zone}"][data-card-code="${id}"]`);
const related = (page: Page) =>
  page.getByRole("button", { name: "相关卡片", exact: true });
const back = (page: Page) => page.getByRole("button", { name: "返回搜索" });
const header = (page: Page) => page.getByTestId("related-source");
const results = (page: Page) => page.locator('[data-card-source="search"]');
async function search(page: Page, query: string) {
  const input = page.getByTestId("deck-search-input");
  await input.fill(query);
  await input.press("Enter");
  await input.blur();
}
async function choose(page: Page, select: string, name: string) {
  await page.getByTestId(select).click();
  await page
    .locator(
      ".neos-select-dropdown:not(.neos-select-dropdown-hidden) .neos-select-item-option-content",
    )
    .getByText(name, { exact: true })
    .click();
}

test.beforeEach(returningDeckEditor);
test.beforeEach(async ({ page }) => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE datas (id INTEGER PRIMARY KEY, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0, level INTEGER, race INTEGER, atk INTEGER);
    CREATE TABLE texts (id INTEGER PRIMARY KEY, name TEXT, desc TEXT);
  `);
  const empty = Buffer.from(db.export());
  db.run(`
    INSERT INTO datas VALUES
      (89631139,17,0,221,8,8192,3000),(89631140,17,89631139,221,8,8192,3000),
      (23995346,65,0,221,12,8192,4500),(79814787,4129,0,0,1,8192,300),
      (71039903,4129,0,0,1,8192,600),(32807846,2,0,0,0,0,0),
      (21844576,17,0,12296,3,1,1000),(8593259,97,0,12296,4,1,1000),
      (10000010,33,0,0,10,1,0),(10,1,0,0,1,1,0),(11,2,0,0,0,0,0);
    ALTER TABLE datas ADD COLUMN ot INTEGER DEFAULT 3;
    UPDATE datas SET ot=1 WHERE id=71039903;
    INSERT INTO texts VALUES
      (89631139,'青眼白龙',''),(89631140,'青眼白龙',''),
      (23995346,'青眼究极龙','「青眼白龙」＋「青眼白龙」＋「青眼白龙」'),
      (79814787,'传说的白石','把「青眼白龙」加入手卡。'),
      (71039903,'太古的白石','把1只「青眼」怪兽特殊召唤。'),
      (32807846,'增援','从卡组把1只4星以下的战士族怪兽加入手卡。'),
      (21844576,'元素英雄 羽翼侠',''),(8593259,'元素英雄 黏土守卫侠',''),
      (10000010,'拉之翼神龙',''),(10,'青眼测试',''),(11,'无关联','');
  `);
  const release = Buffer.from(db.export());
  db.close();
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1" }),
  );
  await page.route(/^https:.*\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release") ? empty : release,
    }),
  );
  await page.route("**/strings.conf", (route) =>
    route.fulfill({
      body: "!system 1020 战士\n!setname 0xdd 青眼\tブルーアイズ\n",
    }),
  );
  await page.route("**/lflist.conf", (route) =>
    route.fulfill({ body: "!A\n79814787 1\n!B\n79814787 0\n" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/mdpro3/deck/list?*", (route) =>
    route.fulfill({ json: { code: 0, data: { total: 0, records: [] } } }),
  );
  await page.goto("/match");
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
  }, draft);
  await expect(card(page, blue, "main")).toBeVisible();
  await expect(page.getByTestId("route-veil")).toBeHidden();
});

for (const phone of [false, true]) {
  test.describe(phone ? "phone" : "desktop", () => {
    if (phone)
      test.use({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
    const press = (target: Locator) => (phone ? target.tap() : target.click());
    if (phone)
      test("reopening the same card from the draft reveals the related list again", async ({
        page,
      }) => {
        const source = card(page, blue, "main");
        for (let i = 0; i < 2; i++) {
          await source.evaluate((node) =>
            node.scrollIntoView({ block: "center" }),
          );
          await expect(header(page)).not.toBeInViewport();
          await press(source);
          await press(related(page));
          await expect(header(page)).toBeInViewport({ timeout: 3000 });
          await expect(card(page, ultimate)).toBeInViewport({ timeout: 3000 });
        }
      });
    test("both entry points, artwork, material, source and explicit additions", async ({
      page,
    }) => {
      await search(page, "青眼白龙");
      for (const target of [
        card(page, blue),
        card(page, blue, "main"),
        card(page, blue + 1),
      ]) {
        await press(target);
        await press(related(page));
        await expect(header(page)).toContainText("青眼白龙");
        await expect(header(page)).toBeInViewport();
        if (phone)
          await expect(page.getByTestId("deck-card-detail")).toBeHidden();
        await expect(results(page)).toHaveText([
          "青眼究极龙",
          "传说的白石",
          "太古的白石",
        ]);
        await expect(page.locator("[data-relation]")).toHaveText([
          "卡名引用与素材 · 2",
          "系列与支援 · 1",
        ]);
        await press(back(page));
      }
      await press(card(page, blue));
      await press(related(page));
      await press(card(page, ultimate));
      await expect(header(page)).toContainText("青眼白龙");
      await expect(page.getByTestId("deck-card-detail-name")).toHaveText(
        "青眼究极龙",
      );
      await press(related(page));
      await expect(header(page)).toContainText("青眼究极龙");
      await expect(card(page, blue)).toHaveCount(1);
      await expect(card(page, blue + 1)).toHaveCount(0);
      await expect(
        page.locator("[data-deck-zone] [data-card-code]"),
      ).toHaveCount(2);
      expect(
        await page.evaluate(
          async () =>
            (await import("/src/ui/BuildDeck/store.ts")).editDeckStore.edited,
        ),
      ).toBe(false);
      if (phone) {
        await press(card(page, blue));
        await press(page.getByRole("button", { name: "添加到主卡组" }));
        await press(
          page
            .getByTestId("deck-card-detail")
            .getByRole("button", { name: /关闭/ }),
        );
      } else await card(page, blue).click({ button: "right" });
      await press(back(page));
      await expect(card(page, blue, "main")).toHaveCount(2);
      await expect(page.getByTestId("deck-search-input")).toHaveValue(
        "青眼白龙",
      );
      await press(card(page, army, "main"));
      await press(related(page));
      await expect(page.getByText("找不到相应卡片")).toBeVisible();
      await expect(results(page)).toHaveCount(0);
      await press(back(page));
      await search(page, "羽翼侠");
      await press(card(page, 21844576));
      await press(related(page));
      await expect(results(page)).toHaveText(["元素英雄 黏土守卫侠"]);
      await expect(page.locator("[data-relation]")).toHaveText([
        "系列与支援 · 1",
      ]);
    });
  });
}

test("restores filters and ordering, follows the pool, badges and editor copy cap", async ({
  page,
}) => {
  await search(page, "青眼");
  await page.getByText("仅搜索卡名").click();
  await page.getByRole("button", { name: "筛选" }).click();
  await page.getByPlaceholder("最小值").first().fill("2000");
  await page.getByRole("button", { name: "确定", exact: true }).click();
  await page.getByRole("button", { name: /排列/ }).click();
  await page.getByText("攻击力从高到低").click();
  const before = ["青眼究极龙", "青眼白龙", "青眼白龙"];
  await expect(results(page)).toHaveText(before);
  await card(page, blue).click();
  await related(page).click();
  const stone = card(page, legend);
  await stone.click({ button: "right" });
  const badge = (zone: string) =>
    card(page, legend, zone).locator('img[src*="Limit"]');
  for (const zone of ["main", "search"])
    await expect(badge(zone)).toHaveAttribute("src", /Limit01/);
  await choose(page, "banlist-select", "B");
  for (const zone of ["main", "search"])
    await expect(badge(zone)).toHaveAttribute("src", /Limit00/);
  for (let i = 0; i < 3; i++) await stone.click({ button: "right" });
  await expect(card(page, legend, "main")).toHaveCount(3);
  await expect(card(page, ancients)).toBeVisible();
  await choose(page, "deck-environment-select", "1103");
  await expect(card(page, ancients)).toHaveCount(0);
  await expect(stone).toBeVisible();
  await page.getByRole("button", { name: "卡组广场", exact: true }).click();
  await search(page, "独立查询");
  await expect(header(page)).toHaveCount(0);
  await choose(page, "deck-environment-select", "OCG");
  await expect(page.getByTestId("deck-search-input")).toHaveValue("独立查询");
  await page.getByRole("button", { name: "卡片数据库" }).click();
  await expect(card(page, ancients)).toBeVisible();
  await back(page).click();
  await expect(page.getByTestId("deck-search-input")).toHaveValue("青眼");
  await expect(page.getByTestId("deck-search-name-only")).toBeChecked();
  await expect(results(page)).toHaveText(before);
});

test("late module load cannot replace the new source and empty lists can exit", async ({
  page,
}) => {
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/relatedCards.ts*", async (route) => {
    await hold;
    await route.continue();
  });
  const loading = page.waitForRequest("**/api/relatedCards.ts*");
  await card(page, blue, "main").click();
  await related(page).click();
  await loading;
  await card(page, army, "main").click();
  await related(page).click();
  await expect(header(page)).toContainText("增援");
  resume();
  await expect(page.getByText("找不到相应卡片")).toBeVisible();
  await expect(results(page)).toHaveCount(0);
  await back(page).click();
  await card(page, 11).click();
  await related(page).click();
  await expect(page.getByText("找不到相应卡片")).toBeVisible();
  await back(page).click();
  await search(page, "传说的白石");
  await expect(results(page)).toHaveCount(1);
});

test("failed related chunk leaves ordinary search usable", async ({ page }) => {
  await page.route("**/api/relatedCards.ts*", (route) => route.abort());
  await card(page, blue, "main").click();
  await related(page).click();
  await expect(page.getByRole("alert")).toContainText("相关卡片加载失败");
  await back(page).click();
  await search(page, "增援");
  await expect(results(page)).toHaveText(["增援"]);
});

test("408 refresh, failure, retry and departure replace related results with the current pool", async ({
  page,
}) => {
  let attempts = 0;
  await page.route(pool408Url, (route) => {
    const responses = [
      pool408Table(blue, legend),
      "unavailable",
      pool408Table(blue, ultimate),
      pool408Table(ultimate),
    ];
    return route.fulfill({ body: responses[attempts++] });
  });
  const env = (value: string) => choose(page, "deck-environment-select", value);
  await card(page, blue, "main").click();
  await related(page).click();
  await env("408");
  await expect(results(page)).toHaveText(["传说的白石"]);
  await expect(card(page, legend).locator('img[src*="Limit"]')).toHaveAttribute(
    "src",
    /Limit01/,
  );
  await env("OCG");
  await expect(card(page, ancients)).toBeVisible();
  await env("408");
  const retry = page.getByRole("button", { name: "重试", exact: true });
  await expect(retry).toBeVisible();
  await expect(results(page)).toHaveCount(0);
  await retry.click();
  await expect(results(page)).toHaveText(["青眼究极龙"]);
  await env("TCG");
  await expect(results(page)).toHaveText(["青眼究极龙", "传说的白石"]);
  await env("408");
  await expect(page.getByText("找不到相应卡片")).toBeVisible();
  await back(page).click();
  await expect(results(page)).toHaveText(["青眼究极龙"]);
  expect(attempts).toBe(4);
});

test("source name follows the active card database", async ({ page }) => {
  await search(page, "拉之翼神龙");
  await card(page, 10000010).click();
  await related(page).click();
  await expect(header(page)).toContainText("拉之翼神龙");
  await choose(page, "deck-environment-select", "1103");
  await expect(header(page)).toContainText("太阳神之翼神龙");
  await choose(page, "deck-environment-select", "OCG");
  await expect(header(page)).toContainText("拉之翼神龙");
});
