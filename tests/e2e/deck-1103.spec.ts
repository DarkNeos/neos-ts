import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import { pool408Table, pool408Url } from "../helpers/pool408";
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
    CREATE TABLE datas (id INTEGER PRIMARY KEY, type INTEGER, ot INTEGER DEFAULT 3, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0);
    CREATE TABLE texts (id INTEGER PRIMARY KEY, name TEXT, desc TEXT);
  `);
  const empty = Buffer.from(db.export());
  db.run(`
    INSERT INTO datas (id,type) VALUES (14558127,33),(77565204,2),(83764718,2);
    INSERT INTO datas (id,type,ot) VALUES (55144522,2,11),(12345001,1,1),(12345002,1,2);
    INSERT INTO texts VALUES (55144522,'强欲之壶',''),(12345001,'地区卡 OCG',''),(12345002,'地区卡 TCG','');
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
  await page.route(pool408Url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: pool408Table(55144522, 83764718),
    }),
  );
  await page.route("**/*.conf", (route) =>
    route.fulfill({
      body: route.request().url().includes("env408-zh-CN")
        ? "!408 A\n55144522 0\n83764718 1\n!408 B\n55144522 2\n"
        : "!Modern\n83764718 0\n",
    }),
  );
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  // Layout preloads Deck Plaza before the tab opens.
  await page.route("**/api/mdpro3/deck/list?*", (route) =>
    route.fulfill({ json: { code: 0, data: { total: 0, records: [] } } }),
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
  // Future Fusion was released after 408. Never fall back to its modern effect.
  await expect(detail).toContainText("这张卡不在 408 卡池中");
  await expect(detail).not.toContainText("现行效果");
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

test("page environment refreshes the query and both grids without editing the deck", async ({
  page,
}) => {
  const header = page.locator("header").filter({
    has: page.getByRole("heading", { name: "卡组编辑", exact: true }),
  });
  await expect(header.getByTestId("deck-environment-select")).toBeVisible();
  const list = header.getByTestId("banlist-select");
  await expect(list).toBeVisible();
  const ash = card(page, 14558127, "search");
  await search(page, "灰流丽");
  await expect(ash).toBeVisible();
  await ash.click();
  await choose(page, "408");
  await expect(ash).toHaveCount(0);
  await expect(page.getByTestId("deck-card-detail")).toContainText(
    "这张卡不在 408 卡池中",
  );
  await expect(page.getByTestId("deck-search-input")).toHaveValue("灰流丽");
  await search(page, "灰流丽");
  await expect(ash).toHaveCount(0);
  await card(page, 14558127).dblclick();
  await expect(card(page, 14558127)).toHaveCount(1);
  await expect(badge(page, 14558127)).toHaveAttribute("src", /Limit00/);
  await search(page, "强欲之壶");
  for (const zone of ["main", "search"])
    await expect(badge(page, 55144522, zone)).toHaveAttribute("src", /Limit00/);
  await list.click();
  await page.getByTitle("408 B", { exact: true }).click();
  for (const zone of ["main", "search"])
    await expect(badge(page, 55144522, zone)).toHaveAttribute("src", /Limit02/);
  await search(page, "灰流丽");
  await choose(page, "OCG");
  await expect(ash).toBeVisible();
  await search(page, "地区卡");
  const results = page.locator('[data-card-source="search"]');
  await expect(results).toHaveText(["地区卡 OCG"]);
  await choose(page, "TCG");
  await expect(results).toHaveText(["地区卡 TCG"]);
  await choose(page, "408");
  await expect(results).toHaveCount(0);
  await expect(list).toContainText("408 B");
  await expect(page.getByTestId("deck-save-status")).toHaveText("本地卡组");
});

test("Deck Plaza keeps its own query and results while the local environment changes", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/mdpro3/deck/list?*", (route) => {
    requests++;
    return route.fulfill({
      json: {
        code: 0,
        message: "",
        data: {
          total: 1,
          records: [
            {
              deckId: "test",
              deckName: "灰流丽卡组",
              deckContributor: "player",
              userId: 12345,
              deckCase: 1082012,
              isDelete: false,
            },
          ],
        },
      },
    });
  });
  await search(page, "灰流丽");
  await expect(card(page, 14558127, "search")).toBeVisible();
  await page.getByRole("button", { name: "卡组广场", exact: true }).click();
  const deck = page.getByTestId("mdpro-online-deck");
  await search(page, "灰流丽");
  await expect(deck).toContainText("灰流丽卡组");
  const before = await deck.textContent();
  await choose(page, "408");
  await page.getByTestId("banlist-select").click();
  await page.getByTitle("408 B", { exact: true }).click();
  await expect(page.getByTestId("deck-search-input")).toHaveValue("灰流丽");
  expect(await deck.textContent()).toBe(before);
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "卡片数据库", exact: true }).click();
  await expect(page.getByTestId("deck-search-input")).toHaveValue("灰流丽");
  await expect(card(page, 14558127, "search")).toHaveCount(0);
  await search(page, "强欲之壶");
  await expect(badge(page, 55144522, "search")).toHaveAttribute(
    "src",
    /Limit02/,
  );
});

test("408 uses each new response for search, badges and additions, including after reload", async ({
  page,
}) => {
  const results = page.locator('[data-card-source="search"]');
  let requests = 0;
  await page.route(pool408Url, (route) => {
    const id = ++requests === 2 ? 14558127 : 55144522;
    return route.fulfill({ contentType: "text/html", body: pool408Table(id) });
  });
  await choose(page, "408");
  await expect(results).toHaveText(["强欲之壶"]);
  await expect(badge(page, 14558127)).toHaveAttribute("src", /Limit00/);
  await search(page, "灰流丽");
  await page.getByTestId("banlist-select").click();
  await page.getByTitle("408 B", { exact: true }).click();
  await expect(badge(page, 55144522)).toHaveAttribute("src", /Limit02/);
  expect(requests).toBe(1);
  await choose(page, "OCG");
  await choose(page, "408");
  await expect(results).toHaveText(["灰流丽"]);
  await expect(badge(page, 14558127)).toHaveCount(0);
  await expect(badge(page, 55144522)).toHaveAttribute("src", /Limit00/);
  await results.click({ button: "right" });
  await expect(card(page, 14558127)).toHaveCount(2);
  await search(page, "");
  await expect(results).toHaveText(["灰流丽"]);
  await page.reload();
  await expect(environment(page)).toContainText("408");
  await expect(results).toHaveText(["强欲之壶"]);
  expect(requests).toBe(3);
});

test("408 clears old results, blocks additions and retries without a fallback", async ({
  page,
}) => {
  await choose(page, "408");
  const results = page.locator('[data-card-source="search"]');
  await expect(results).toHaveCount(2);
  await choose(page, "OCG");
  await card(page, 55144522).click();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route(pool408Url, async (route) => {
    if (++requests === 1) {
      await held;
      return route.abort();
    }
    return route.fulfill({
      body:
        requests === 2 ? "<html>unavailable</html>" : pool408Table(83764718),
    });
  });
  await choose(page, "408");
  const detail = page.getByTestId("deck-card-detail");
  await expect(detail).toContainText("正在加载");
  await expect(results).toHaveCount(0);
  await expect(badge(page, 55144522)).toHaveCount(0);
  await card(page, 55144522).dblclick();
  await expect(card(page, 55144522)).toHaveCount(1);
  await search(page, "死者苏生");
  await expect(results).toHaveCount(0);
  release();
  const retry = page.getByRole("button", { name: "重试", exact: true });
  await expect(retry).toBeVisible();
  await expect(environment(page)).toContainText("408");
  await expect(results).toHaveCount(0);
  await card(page, 55144522).dblclick();
  await expect(card(page, 55144522)).toHaveCount(1);
  await retry.click();
  await expect.poll(() => requests).toBe(2);
  await expect(retry).toBeVisible();
  await expect(results).toHaveCount(0);
  await retry.click();
  await expect(results).toHaveText(["死者苏生"]);
  await expect(retry).toHaveCount(0);
  await expect(badge(page, 83764718)).toHaveAttribute("src", /Limit01/);
  expect(requests).toBe(3);
});

test("leaving 408 cancels its download before the next selection", async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    pool408Url,
    async (route) => {
      await held;
      await route.fulfill({ body: pool408Table(14558127) });
    },
    { times: 1 },
  );
  const pending = page.waitForRequest(pool408Url);
  const cancelled = page.waitForEvent(
    "requestfailed",
    (request) => request.url() === pool408Url,
  );
  await choose(page, "408");
  await pending;
  await choose(page, "OCG");
  await cancelled;
  await expect(card(page, 14558127, "search")).toBeVisible();
  await choose(page, "408");
  await expect(card(page, 55144522, "search")).toBeVisible();
  release();
  await search(page, "灰流丽");
  await expect(card(page, 14558127, "search")).toHaveCount(0);
});

test("408 ignores archived markup and rejects ambiguous or truncated tables", async ({
  page,
}) => {
  const old = pool408Table(14558127);
  const current = pool408Table(55144522);
  const shifted = current
    .replace("</th>", "</th><th></th>")
    .replace("</td>", "</td><td>14558127</td>");
  const archived = `<!--${old}${old}-->`;
  const pages = [
    shifted,
    `<!doctype html><html hidden><body>${current}</body></html>`,
    `<html><body hidden>${current}</body></html>`,
    `<html><BODY style="opacity:0">${current}</BODY></html>`,
    current.replace("55144522", "5514<script>4522</script>"),
    current.replace("55144522", "5514<style>4522</style>"),
    current.replace("<span>1</span>", "<script>1</script>"),
    current.replace("55144522", "5514<span hidden>4522</span>"),
    current.replace("<span>55144522", "<span hidden>55144522"),
    current.replace("<td><span>55144522", "<td hidden><span>55144522"),
    current.replace("<tbody>", '<tbody aria-hidden="true">'),
    current.replace("<span>55144522", '<span style="display: none">55144522'),
    current.replace("<span>55144522", '<span style="opacity: 0">55144522'),
    current.replace("<tbody>", '<tbody style="opacity:0%">'),
    current.replace("参考译名", "8位密码").replace(">Card<", ">14558127<"),
    old + current,
    archived,
    current.replace("</tbody>", "</tbody><tbody></tbody>"),
    current.replace(
      "</thead>",
      "</thead><thead><tr><th>序号</th></tr></thead>",
    ),
    archived + current.slice(0, -10),
    current.replace("<td>", '<td colspan="2">'),
    `<!doctype html><html><body class="typora-export">${archived}<script>${old}</script><template>${old}</template>${current}</body></html>`,
  ];
  let attempts = 0;
  await page.route(pool408Url, (route) =>
    route.fulfill({ contentType: "text/html", body: pages[attempts++] }),
  );
  await choose(page, "408");
  const results = page.locator('[data-card-source="search"]');
  const retry = page.getByRole("button", { name: "重试", exact: true });
  for (let i = 1; i < pages.length; i++) {
    await expect.poll(() => attempts).toBe(i);
    await expect(retry).toBeVisible();
    await expect(results).toHaveCount(0);
    await retry.click();
  }
  await expect(results).toHaveText(["强欲之壶"]);
});
