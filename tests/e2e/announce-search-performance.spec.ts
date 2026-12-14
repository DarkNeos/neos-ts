import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

test.use({ viewport: { width: 1280, height: 1000 } });

const CARD_COUNT = 1203;
let database: Buffer;
let emptyDatabase: Buffer;

test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  emptyDatabase = Buffer.from(db.export());
  for (let index = 1; index <= CARD_COUNT; index++) {
    const code = 1000000 + index;
    db.run("INSERT INTO datas (id, type) VALUES (?, 33)", [code]);
    db.run("INSERT INTO texts VALUES (?, ?, ?)", [
      code,
      `分页候选 ${String(index).padStart(4, "0")}`,
      `第 ${index} 张卡片的效果文本`,
    ]);
  }
  database = Buffer.from(db.export());
  db.close();
});

async function openDeclaration(page: Page) {
  await page.evaluate(async () => {
    const { displayAnnounceModal } = await import(
      "/src/ui/Duel/Message/AnnounceModal/index.tsx"
    );
    void displayAnnounceModal([1]);
  });
  await expect(page.getByTestId("duel-announce-search")).toBeVisible();
}

async function setup(page: Page) {
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({
      body: route.request().url().includes("test-release.cdb")
        ? emptyDatabase
        : database,
    }),
  );
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route(/\/\d+\.webp(?:\?.*)?$/, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="438"><rect width="300" height="438" fill="gray"/></svg>',
    }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.evaluate(async () => {
    const { initializeApp } = await import("/src/ui/Layout/utils.ts");
    await initializeApp();
    const { initUIContainer } = await import("/src/container/compat.ts");
    const { matStore } = await import("/src/stores/index.ts");
    window.__sent = [];
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: {
        readyState: WebSocket.OPEN,
        send: (data: Uint8Array) => window.__sent.push([...data]),
      },
    });
    matStore.selfType = 1;
    matStore.currentPlayer = 0;
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
  await openDeclaration(page);
  await page.getByTestId("duel-announce-search").fill("分页候选");
  await page.getByTestId("duel-announce-search").press("Enter");
  await expect(page.getByTestId("duel-announce-card-option")).toHaveCount(30);
}

test("large declaration searches bound card DOM and preserve choices across pages", async ({
  page,
}) => {
  await setup(page);
  const surface = page.getByTestId("duel-announce-modal");
  const options = surface.getByTestId("duel-announce-card-option");
  await expect(surface.getByTestId("duel-announce-results-count")).toHaveText(
    `共 ${CARD_COUNT} 张，当前显示 1–30`,
  );
  await expect(options.locator("img[loading=lazy]")).toHaveCount(30);
  await expect(options.locator("img")).toHaveCount(30);

  const first = options.first().getByRole("checkbox");
  const firstName = await first.getAttribute("aria-label");
  await first.focus();
  await first.press("Space");
  await expect(first).toBeChecked();
  await surface.locator(".neos-pagination-next").click();
  await expect(options).toHaveCount(30);
  await expect(surface.getByTestId("duel-announce-selected")).toHaveText(
    `已选：${firstName}（不在当前页）`,
  );
  await expect(page.getByTestId("duel-announce-submit")).toBeEnabled();
  await surface.locator(".neos-pagination-prev").click();
  await expect(first).toBeChecked();

  // 最后一页仍可达，选项提交卡号，不能提交当前页中的数组下标。
  await surface.locator(".neos-pagination-item").last().click();
  await expect(options).toHaveCount(3);
  const last = options.last();
  const selectedCode = Number(await last.getAttribute("data-card-code"));
  await last.locator("strong").click();
  await expect(last.getByRole("checkbox")).toBeChecked();
  await page.getByTestId("duel-announce-submit").click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  const response = await page.evaluate(() => window.__sent[0].slice(-4));
  expect(new DataView(new Uint8Array(response).buffer).getUint32(0, true)).toBe(
    selectedCode,
  );
});

test("new searches and declaration requests reset pagination and selection", async ({
  page,
}) => {
  await setup(page);
  const surface = page.getByTestId("duel-announce-modal");
  const options = surface.getByTestId("duel-announce-card-option");
  await surface.locator(".neos-pagination-next").click();
  await options.first().getByRole("checkbox").check();
  await page.getByTestId("duel-announce-name-only").check();
  await expect(
    surface.getByTestId("duel-announce-results-count"),
  ).toContainText("当前显示 1–30");
  await expect(page.getByTestId("duel-announce-submit")).toBeDisabled();

  await surface.locator(".neos-pagination-next").click();
  await options.first().getByRole("checkbox").check();
  await page.getByTestId("duel-announce-search").fill("分页候选 0001");
  await page.getByTestId("duel-announce-search-submit").click();
  await expect(options).toHaveCount(1);
  await expect(surface.locator(".neos-pagination")).toHaveCount(0);
  await expect(page.getByTestId("duel-announce-submit")).toBeDisabled();
  await options.first().getByRole("checkbox").check();

  await openDeclaration(page);
  await expect(page.getByTestId("duel-announce-search")).toHaveValue("");
  await expect(options).toHaveCount(0);
  await expect(page.getByTestId("duel-announce-submit")).toBeDisabled();
  await expect(surface.getByTestId("duel-announce-selected")).toHaveText(
    "尚未选择卡片",
  );
});

test("IME confirmation does not search until a separate Enter press", async ({
  page,
}) => {
  await setup(page);
  const input = page.getByTestId("duel-announce-search");
  const options = page.getByTestId("duel-announce-card-option");
  await options.first().getByRole("checkbox").check();
  await input.fill("分页候选 0001");
  await input.dispatchEvent("compositionstart");
  await input.dispatchEvent("keydown", {
    key: "Enter",
    code: "Enter",
    isComposing: true,
    keyCode: 229,
  });
  await input.dispatchEvent("compositionend");
  await input.dispatchEvent("keyup", { key: "Enter", code: "Enter" });
  await expect(options).toHaveCount(30);
  await expect(page.getByTestId("duel-announce-submit")).toBeEnabled();
  await input.press("Enter");
  await expect(options).toHaveCount(1);
  await expect(page.getByTestId("duel-announce-submit")).toBeDisabled();
});

test("pagination advances once per key and labels three-page jumps", async ({
  page,
}, info) => {
  await setup(page);
  const pager = page.getByRole("navigation", { name: "分页" });
  const current = pager.locator('[aria-current="page"]');
  await expect(current).toHaveText("1");
  const next = pager.getByRole("button", { name: "下一页" });
  await pager.locator(".neos-pagination-item").last().focus();
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(current).toHaveText("2");
  await next.press("Space");
  await expect(current).toHaveText("3");
  const jump = pager.getByRole("button", { name: "向后 3 页" });
  await expect(jump.locator("svg")).toBeVisible();
  await jump.click();
  await expect(current).toHaveText("6");
  await pager.getByRole("button", { name: "向前 3 页" }).click();
  await expect(current).toHaveText("3");
  await page.screenshot({ path: info.outputPath("pager.png") });
});
