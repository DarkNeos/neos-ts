import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { returningDeckEditor } from "./helpers/deckTour";

const card = (page: Page, id: number, zone = "main") =>
  page.locator(`[data-card-source="${zone}"][data-card-code="${id}"]`);
const badge = (page: Page, id: number, zone?: string) =>
  card(page, id, zone).locator('img[src*="Limit"]');
const environment = (page: Page) => page.getByTestId("deck-environment-select");
const options = (page: Page) =>
  page.locator(
    ".neos-select-dropdown:not(.neos-select-dropdown-hidden) .neos-select-item-option-content",
  );
async function choose(page: Page, name: string) {
  await environment(page).click();
  await options(page).getByText(name, { exact: true }).click();
}
async function search(page: Page, name: string) {
  const input = page.getByTestId("deck-search-input");
  await input.fill(name);
  await input.press("Enter");
}

test.beforeEach(returningDeckEditor);
test.beforeEach(async ({ page }) => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(`
    CREATE TABLE datas (id INTEGER PRIMARY KEY, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0);
    CREATE TABLE texts (id INTEGER PRIMARY KEY, name TEXT, desc TEXT);
  `);
  const empty = Buffer.from(db.export());
  db.run(`
    INSERT INTO datas (id,type) VALUES (14558127,33),(77565204,2),(83764718,2);
    INSERT INTO texts VALUES (14558127,'灰流丽','池外现行效果'),(77565204,'未来融合','现行效果'),(83764718,'死者苏生','');
  `);
  const release = Buffer.from(db.export());
  db.close();
  await page.route("**/ygopro-images-*/**", (route) => route.abort());
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1" }),
  );
  // Only the normal databases are fixtures. Load the actual Vite asset for 1103.
  await page.route(/^https:.*\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release") ? empty : release,
    }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({ body: "!Modern\n83764718 0\n" }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/match");
  await page.evaluate(async () => {
    await (await import("/src/ui/Layout/utils.ts")).initializeApp();
    const { deckStore } = await import("/src/stores/index.ts");
    await deckStore.add({
      deckName: "1103 tests",
      main: [14558127, 77565204, 55144522, 83764718, 5318639],
      side: [83764719],
      extra: [],
    });
    history.pushState({}, "", "/build");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.getByText("1103 tests", { exact: true }).click();
  await expect(card(page, 14558127)).toBeVisible();
});

test("a card missing from the modern database keeps its ID without leaking 1103 metadata", async ({
  page,
}) => {
  // The fixture has no modern entry for 旋风. One copy was already in the deck.
  const copies = card(page, 5318639);
  await choose(page, "1103");
  await search(page, "旋风");
  await card(page, 5318639, "search").click({ button: "right" });
  await expect(copies).toHaveText(["旋风", "旋风"]);
  await choose(page, "OCG");
  await expect(copies).toHaveText(["", ""]);
  await choose(page, "1103");
  await expect(copies).toHaveText(["旋风", "旋风"]);
});

test("1103 filters the pool, refreshes details and badges and preserves the draft", async ({
  page,
}) => {
  await card(page, 77565204).click();
  const detail = page.getByTestId("deck-card-detail");
  await expect(detail).toContainText("现行效果");
  await search(page, "灰流丽");
  await expect(card(page, 14558127, "search")).toBeVisible();
  await environment(page).click();
  await expect(options(page)).toHaveText(["OCG", "TCG", "408", "1103"]);
  await page.getByTitle("1103", { exact: true }).click();
  await expect(page.getByTestId("banlist-select")).toContainText("2011.3.1");
  await expect(detail).toContainText("1103 生效效果");
  await expect(card(page, 14558127, "search")).toHaveCount(0);
  await expect(badge(page, 14558127)).toHaveAttribute("src", /Limit00/);
  await card(page, 14558127).dblclick();
  await expect(card(page, 14558127)).toHaveCount(1);
  await card(page, 14558127).click();
  await expect(detail).toContainText("这张卡不在 1103 卡池中");
  await expect(detail).not.toContainText("池外现行效果");
  await expect(badge(page, 55144522)).toHaveAttribute("src", /Limit00/);
  await expect(badge(page, 83764718)).toHaveAttribute("src", /Limit01/);
  await expect(badge(page, 83764719, "side")).toHaveAttribute("src", /Limit01/);
  await expect(badge(page, 5318639)).toHaveAttribute("src", /Limit02/);
  await search(page, "");
  await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
  await search(page, "死者苏生");
  await expect(badge(page, 83764718, "search")).toHaveAttribute(
    "src",
    /Limit01/,
  );
  await card(page, 83764718, "search").click({ button: "right" });
  await expect(card(page, 83764718)).toHaveCount(2);
  // The three-copy editor cap spans zones and alternate artwork.
  await card(page, 83764720, "search").click({ button: "right" });
  await expect(card(page, 83764720)).toHaveCount(0);
  await card(page, 77565204).click();
  await choose(page, "OCG");
  await expect(detail).toContainText("现行效果");
  await expect(card(page, 83764718)).toHaveCount(2);
  await expect(badge(page, 83764718, "search")).toHaveAttribute(
    "src",
    /Limit00/,
  );
  await expect(badge(page, 14558127)).toHaveCount(0);
  await choose(page, "1103");
  await page.reload();
  await expect(environment(page)).toContainText("1103");
  await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
});

test("1103 waits for its own database, ignores stale failures and retries", async ({
  page,
}) => {
  let fail!: () => void;
  const held = new Promise<void>((resolve) => {
    fail = resolve;
  });
  let attempts = 0;
  await page.route("**/1103/zh-CN.cdb", async (route) => {
    attempts++;
    if (attempts === 1) await held;
    if (attempts <= 2) await route.fulfill({ body: "invalid database" });
    else await route.continue();
  });
  await card(page, 77565204).click();
  const detail = page.getByTestId("deck-card-detail");
  await expect(detail).toContainText("现行效果");
  await choose(page, "1103");
  await expect.poll(() => attempts).toBe(1);
  await expect(page.locator('[data-card-source="search"]')).toHaveCount(0);
  await expect(detail).toContainText("正在加载");
  await expect(detail).not.toContainText("现行效果");
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  const add = detail.getByRole("button", { name: "添加到主卡组" });
  await expect(add).toBeDisabled();
  await expect(
    detail.getByRole("button", { name: "添加到副卡组" }),
  ).toBeDisabled();
  await page.setViewportSize(desktop);
  await choose(page, "408");
  await expect(detail).toContainText("现行效果");
  const response = page.waitForResponse("**/1103/zh-CN.cdb");
  fail();
  // Let the editor consume the invalid body and clear the rejected request
  // before triggering another selection.
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(environment(page)).toContainText("408");
  await choose(page, "1103");
  await expect(page.getByText(/1103 卡池加载失败/)).toBeVisible();
  await expect(environment(page)).toContainText("408");
  await choose(page, "1103");
  await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
  expect(attempts).toBe(3);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(add).toBeEnabled();
  await add.click();
  await expect(card(page, 77565204)).toHaveCount(2);
});

for (const outcome of ["success", "failure"] as const) {
  test(`1103 download ${outcome} preserves a newer preference from another tab`, async ({
    page,
  }) => {
    const key = "neos-banlist-selection";
    const changed = JSON.stringify({ environment: "408", selected: {} });
    await page.route("**/1103/zh-CN.cdb", async (route) => {
      // Simulate shared storage changing while this tab fetches the pool.
      await page.evaluate(
        ([key, value]) => localStorage.setItem(key, value),
        [key, changed],
      );
      if (outcome === "failure")
        await route.fulfill({ body: "invalid database" });
      else await route.continue();
    });
    await choose(page, "1103");
    if (outcome === "failure") {
      await expect(page.getByText(/1103 卡池加载失败/)).toBeVisible();
      await expect(environment(page)).toContainText("OCG");
    } else {
      await expect(page.getByText("(5314)", { exact: true })).toBeVisible();
      await expect(environment(page)).toContainText("1103");
    }
    expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(
      changed,
    );
  });
}
