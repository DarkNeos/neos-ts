import { createHash } from "node:crypto";

import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

import config from "../../neos.config.json";

const resourceUrl = "/download-test.bin";

async function download(page: Page, chunkSize = 4) {
  return page.evaluate(
    async ({ resourceUrl, chunkSize }) => {
      const modulePath = "/src/infra/pfetch.ts";
      const { pfetch } = await import(modulePath);
      const progress: number[] = [];
      try {
        const response = await pfetch(resourceUrl, {
          chunkSize,
          progressCallback: (value: number) => progress.push(value),
        });
        const bytes = await response.arrayBuffer();
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return {
          status: response.status,
          length: bytes.byteLength,
          contentLength: response.headers.get("content-length"),
          contentRange: response.headers.get("content-range"),
          hash: Array.from(new Uint8Array(digest), (value) =>
            value.toString(16).padStart(2, "0"),
          ).join(""),
          progress,
          error: "",
        };
      } catch (error) {
        return { error: (error as Error).message, progress };
      }
    },
    { resourceUrl, chunkSize },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route("**/download-test-page", (route) =>
    route.fulfill({ contentType: "text/html", body: "<html></html>" }),
  );
  await page.goto("/download-test-page");
});

test("downloads 5 MB ranges and assembles the exact file", async ({ page }) => {
  const body = Buffer.alloc(12_300_001);
  for (let index = 0; index < body.length; index++) body[index] = index % 251;
  const requests: string[] = [];
  await page.route(`**${resourceUrl}`, async (route) => {
    const range = route.request().headers().range;
    requests.push(range);
    const [, startText, endText] = range.match(/^bytes=(\d+)-(\d+)$/)!;
    const start = Number(startText);
    const end = Math.min(Number(endText), body.length - 1);
    await route.fulfill({
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${body.length}`,
        ETag: '"test-version"',
      },
      body: body.subarray(start, end + 1),
    });
  });

  const result = await download(page, 5_000_000);
  expect(result.error).toBe("");
  expect(result.status).toBe(200);
  expect(result.length).toBe(body.length);
  expect(result.contentLength).toBe(String(body.length));
  expect(result.contentRange).toBeNull();
  expect(result.hash).toBe(createHash("sha256").update(body).digest("hex"));
  expect(requests).toEqual([
    "bytes=0-4999999",
    "bytes=5000000-9999999",
    "bytes=10000000-12300000",
  ]);
  expect(result.progress.at(-1)).toBe(1);
  expect(result.progress.slice(0, -1).every((value) => value < 1)).toBe(true);
  expect(result.progress).toEqual([...result.progress].sort((a, b) => a - b));
});

test("uses the full response when the server ignores Range", async ({
  page,
}) => {
  let requests = 0;
  await page.route(`**${resourceUrl}`, (route) => {
    requests++;
    return route.fulfill({ body: "complete resource" });
  });
  const result = await download(page);
  expect(result.error).toBe("");
  expect(result.length).toBe(17);
  expect(requests).toBe(1);
});

test("falls back to a full GET when Content-Range is unavailable", async ({
  page,
}) => {
  const requests: (string | undefined)[] = [];
  await page.route(`**${resourceUrl}`, (route) => {
    const range = route.request().headers().range;
    requests.push(range);
    return route.fulfill({
      status: range ? 206 : 200,
      body: range ? "abcd" : "abcdefgh",
    });
  });
  const result = await download(page);
  expect(result.error).toBe("");
  expect(result.length).toBe(8);
  expect(requests).toEqual(["bytes=0-3", undefined]);
});

test("retries only the failed range", async ({ page }) => {
  const requests: string[] = [];
  await page.route(`**${resourceUrl}`, (route) => {
    const range = route.request().headers().range;
    requests.push(range);
    if (requests.length === 2) return route.fulfill({ status: 503 });
    const start = range === "bytes=0-3" ? 0 : 4;
    return route.fulfill({
      status: 206,
      headers: { "Content-Range": `bytes ${start}-${start + 3}/8` },
      body: start === 0 ? "abcd" : "efgh",
    });
  });
  const result = await download(page);
  expect(result.error).toBe("");
  expect(result.length).toBe(8);
  expect(requests).toEqual(["bytes=0-3", "bytes=4-7", "bytes=4-7"]);
});

for (const fault of ["offset", "truncated", "version"] as const) {
  test(`rejects a ${fault} error instead of assembling corrupt data`, async ({
    page,
  }) => {
    await page.route(`**${resourceUrl}`, (route) => {
      const second = route.request().headers().range === "bytes=4-7";
      const start = second ? (fault === "offset" ? 0 : 4) : 0;
      return route.fulfill({
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${start + 3}/8`,
          ETag: fault === "version" && second ? '"v2"' : '"v1"',
        },
        body: fault === "truncated" && second ? "ef" : "abcd",
      });
    });
    const result = await download(page);
    expect(result.error).toContain(
      fault === "version" ? "资源已更新" : "分段内容不完整",
    );
    expect(result.progress).not.toContain(1);
  });
}

test("times out reading a range body and stops retrying after cancellation", async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const modulePath = "/src/infra/pfetch.ts";
    const { pfetch } = await import(modulePath);
    const fetchOriginal = window.fetch;
    const requests: string[] = [];
    const controller = new AbortController();
    window.fetch = async (_input, init) => {
      requests.push(new Headers(init?.headers).get("range")!);
      return new Response(
        new ReadableStream({
          start(stream) {
            stream.enqueue(new Uint8Array([1]));
            init?.signal?.addEventListener("abort", () => {
              stream.error(new DOMException("Aborted", "AbortError"));
            });
          },
        }),
        { status: 206, headers: { "Content-Range": "bytes 0-3/8" } },
      );
    };
    let timeoutError = "";
    let cancelError = "";
    try {
      try {
        await pfetch("/test", { chunkSize: 4, timeoutMs: 30 });
      } catch (error) {
        timeoutError = (error as Error).message;
      }
      setTimeout(() => controller.abort(), 10);
      try {
        await pfetch("/test", {
          chunkSize: 4,
          init: { signal: controller.signal },
        });
      } catch (error) {
        cancelError = (error as Error).message;
      }
    } finally {
      window.fetch = fetchOriginal;
    }
    return { requests, timeoutError, cancelError };
  });
  expect(result.timeoutError).toContain("超时或已取消");
  expect(result.cancelError).toContain("超时或已取消");
  expect(result.requests).toEqual(Array(4).fill("bytes=0-3"));
});

async function databaseRoutes(page: Page) {
  const state = {
    mismatch: false as false | "length" | "etag" | "modified",
    recovery: "http" as
      | "http"
      | "truncated"
      | "emptyDatabase"
      | "missingColumn"
      | "ok",
  };
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER, alias INTEGER DEFAULT 0, setcode INTEGER DEFAULT 0); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  const preRelease = Buffer.from(db.export());
  db.run(
    "INSERT INTO datas (id,type) VALUES (123, 1); INSERT INTO texts VALUES (123, '分段下载测试', '卡库初始化成功'); ALTER TABLE datas DROP COLUMN setcode;",
  );
  const missingColumn = Buffer.from(db.export());
  db.run(
    "ALTER TABLE datas ADD COLUMN setcode INTEGER DEFAULT 0; CREATE TABLE padding (data BLOB); INSERT INTO padding VALUES (zeroblob(5100000));",
  );
  const release = Buffer.from(db.export());
  db.run("UPDATE texts SET name = '旧版下载测试'");
  const stale = Buffer.from(db.export());
  db.run("INSERT INTO padding VALUES (zeroblob(8192))");
  const longer = Buffer.from(db.export());
  db.close();
  const requests: { file: string; range?: string; url: string }[] = [];
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) => {
    const url = route.request().url();
    const file = new URL(url).pathname.split("/").pop()!;
    const range = route.request().headers().range;
    requests.push({ file, range, url });
    if (!range) {
      if (state.recovery === "http") return route.fulfill({ status: 503 });
      const body = {
        emptyDatabase: preRelease,
        missingColumn,
        ok: release,
        truncated: release.subarray(0, -4096),
      }[state.recovery];
      return route.fulfill({
        body,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }
    const [, startText, endText] = range.match(/^bytes=(\d+)-(\d+)$/)!;
    const start = Number(startText);
    const outdated = file === "cards.cdb" && start === 0 && state.mismatch;
    const body =
      file !== "cards.cdb"
        ? preRelease
        : outdated === "length"
        ? longer
        : outdated
        ? stale
        : release;
    const end = Math.min(Number(endText), body.length - 1);
    return route.fulfill({
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${body.length}`,
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "Content-Range, ETag, Last-Modified",
        ETag: outdated === "etag" ? '"v1"' : '"v2"',
        "Last-Modified":
          outdated === "modified"
            ? "Sun, 01 Nov 2026 00:00:00 GMT"
            : "Mon, 02 Nov 2026 00:00:00 GMT",
      },
      body: body.subarray(start, end + 1),
    });
  });
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/mdpro3/deck/list?*", (route) =>
    route.fulfill({ json: { code: 0, data: { total: 0, records: [] } } }),
  );
  await page.route(/\/\d+\.(webp|jpg)$/, (route) =>
    route.fulfill({ path: "neos-assets/card_back.webp" }),
  );
  return { state, requests, release };
}

test("starts the release download before the prerelease version resolves", async ({
  page,
}) => {
  const { requests } = await databaseRoutes(page);
  const version = Promise.withResolvers<void>();
  await page.route("**/version.txt", async (route) => {
    await version.promise;
    await route.fallback();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect
    .poll(() => requests.some(({ file }) => file === "cards.cdb"))
    .toBe(true);
  expect(requests.some(({ file }) => file === "test-release.cdb")).toBe(false);
  expect((await initializationState(page)).ready).toBe(false);
  version.resolve();
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  expect(
    requests.find(({ file }) => file === "test-release.cdb")?.url,
  ).toContain("?v=1792173550");
});

test("card database and configuration requests use the mirror selected by the active environment", async ({
  page,
}) => {
  const { requests } = await databaseRoutes(page);
  const source = new URL(config.releaseResource.cdb).origin;
  const target = "https://test-mirror.example.test";
  const resourceMirrors = { [source + "/"]: target + "/" };
  await page.route("**/neos.config.json*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "export default " + JSON.stringify({ ...config, resourceMirrors }),
    }),
  );
  const paths = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === target) paths.add(url.pathname + url.search);
  });
  await page.route(source + "/**", (route) => route.abort("failed"));
  await page.goto("/match");
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  expect(requests).toHaveLength(3);
  for (const { url } of requests) expect(new URL(url).origin).toBe(target);
  for (const url of [
    config.stringsUrl,
    config.releaseResource.lflist,
    config.env408Resource.lflist,
    config.preReleaseResource.version,
    config.preReleaseResource.config + "?v=1792173550",
  ]) {
    const { pathname, search } = new URL(url);
    expect(paths.has(pathname + search)).toBe(true);
  }
});

test("a cold lobby can initialize and search with the primary card CDN offline", async ({
  page,
}) => {
  const { requests } = await databaseRoutes(page);
  await page.route("https://cdn02.moecube.com:444/**", (route) =>
    route.abort("failed"),
  );
  await page.goto("/match");
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  expect(requests).toHaveLength(3);
  for (const { url } of requests)
    expect(new URL(url).origin).toBe("https://cdncf.moecube.com");
  await searchReleaseCard(page);
  await page.reload();
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  expect(requests).toHaveLength(3);
});

test("neither MC queue accepts a match before recovery, and recovery never queues automatically", async ({
  page,
}) => {
  const { state } = await databaseRoutes(page);
  state.mismatch = "etag";
  const queues: string[] = [];
  await page.route("**/accounts/authUser", (route) =>
    route.fulfill({ json: { u16Secret: 123 } }),
  );
  await page.route("**/ygopro/match?*", (route) => {
    queues.push(new URL(route.request().url()).searchParams.get("arena")!);
    return route.fulfill({ status: 503 });
  });
  const login = Buffer.from(
    "id=42&external_id=42&username=Test&token=fixture",
  ).toString("base64");
  await page.goto("/match/?sso=" + encodeURIComponent(login));
  const retry = page.getByRole("button", { name: "重新加载资源" });
  await expect(retry).toBeVisible();
  const athletic = page.getByRole("button", { name: /MC竞技匹配/ });
  const entertain = page.getByRole("button", { name: /MC娱乐匹配/ });
  for (const button of [athletic, entertain]) {
    await expect(button).toBeDisabled();
    await button.evaluate((element: HTMLButtonElement) => element.click());
  }
  expect(queues).toEqual([]);
  state.mismatch = false;
  await retry.click();
  await expect(athletic).toBeEnabled();
  await expect(entertain).toBeEnabled();
  expect(queues).toEqual([]);
  await athletic.click();
  await expect.poll(() => queues).toEqual(["athletic"]);
  await entertain.click();
  await expect.poll(() => queues).toEqual(["athletic", "entertain"]);
});

test("initializes the app from card databases downloaded in 5 MB ranges", async ({
  page,
}) => {
  const { requests, release } = await databaseRoutes(page);
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const modulePath = "/src/api/cards.ts";
        const { fetchCard } = await import(modulePath);
        return fetchCard(123).text.name;
      }),
    )
    .toBe("分段下载测试");
  expect(
    requests
      .filter(({ file }) => file === "cards.cdb")
      .map(({ range }) => range),
  ).toEqual(["bytes=0-4999999", `bytes=5000000-${release.length - 1}`]);
  expect(
    requests
      .filter(({ file }) => file === "test-release.cdb")
      .map(({ range }) => range),
  ).toEqual(["bytes=0-4999999"]);
});

async function initializationState(page: Page) {
  return page.evaluate(async () => {
    const { initStore } = await import("/src/stores/index.ts");
    const { useConfig } = await import("/src/config/index.ts");
    const key = "neos-replay-resource-v1:" + useConfig().releaseResource.cdb;
    const cached = await new Promise<ArrayBuffer | undefined>(
      (resolve, reject) => {
        const open = indexedDB.open("keyval-store");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction("keyval").objectStore("keyval").get(key);
          get.onsuccess = () => resolve(get.result?.bytes);
          get.onerror = () => reject(get.error);
          db.close();
        };
      },
    );
    return {
      ready: initStore.ready,
      progress: initStore.sqlite.progress,
      cached: cached
        ? Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", cached)),
          )
        : null,
    };
  });
}

async function searchReleaseCard(page: Page) {
  await page.getByRole("button", { name: "卡组编辑" }).click();
  const search = page.getByTestId("deck-search-input");
  await search.fill("分段下载测试");
  await search.press("Enter");
  const card = page.locator(
    '[data-card-source="search"][data-card-code="123"]',
  );
  await card.scrollIntoViewIfNeeded();
  await expect(card).toBeInViewport();
}

for (const field of ["length", "etag", "modified"] as const) {
  test(`automatically replaces conflicting ${field} ranges with one complete database`, async ({
    page,
  }) => {
    const { state, requests, release } = await databaseRoutes(page);
    state.mismatch = field;
    state.recovery = "ok";
    await page.goto("/match");
    await expect
      .poll(() => initializationState(page))
      .toEqual({
        ready: true,
        progress: 1,
        cached: Array.from(createHash("sha256").update(release).digest()),
      });
    await expect(page.getByTestId("connection-status")).toHaveCount(0);
    const calls = requests.filter(({ file }) => file === "cards.cdb");
    expect(calls).toHaveLength(3);
    expect(calls[0].range).toBe("bytes=0-4999999");
    expect(calls[1].range).toMatch(/^bytes=5000000-/);
    expect(calls[1].url).toBe(calls[0].url);
    expect(calls[2].range).toBeUndefined();
    expect(new URL(calls[2].url).searchParams.get("retry")).toBeTruthy();
    await searchReleaseCard(page);
  });
}

for (const invalid of ["emptyDatabase", "missingColumn"] as const) {
  test(`rejects a complete SQLite response that cannot supply searchable cards (${invalid})`, async ({
    page,
  }) => {
    const { state, requests } = await databaseRoutes(page);
    state.mismatch = "modified";
    state.recovery = invalid;
    await page.goto("/match");
    await expect(page.getByTestId("connection-status")).toContainText(
      "下载期间资源已更新",
    );
    expect(await initializationState(page)).toEqual({
      ready: false,
      progress: 0,
      cached: null,
    });
    expect(requests.filter(({ file }) => file === "cards.cdb")).toHaveLength(3);
  });
}

test("keeps an expired complete database intact if the replacement is truncated", async ({
  page,
}) => {
  const { state, requests } = await databaseRoutes(page);
  await page.goto("/match");
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  const before = await initializationState(page);
  expect(before.cached).not.toBeNull();
  await page.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60 * 1000));
  state.mismatch = "etag";
  state.recovery = "truncated";
  for (const count of [1, 2]) {
    await page.reload();
    await expect.poll(() => initializationState(page)).toEqual(before);
    expect(
      requests.filter(({ file, range }) => file === "cards.cdb" && !range),
    ).toHaveLength(count);
  }
  await searchReleaseCard(page);
});

for (const via of ["banner", "account menu"]) {
  test(`recovers from stale ranges via the ${via} without a refresh`, async ({
    page,
    context,
  }, info) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 390, height: 844 });
    const { state, requests, release } = await databaseRoutes(page);
    state.mismatch = "etag";
    state.recovery = via === "banner" ? "http" : "truncated";
    await page.addInitScript(() => {
      const fetch = window.fetch;
      window.fetch = (input, init) => {
        if (String(input).includes("/cards.cdb") && init?.cache !== "no-store")
          throw new Error("Database range could reuse stale HTTP cache");
        return fetch(input, init);
      };
    });
    let navigations = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest()) navigations++;
    });
    await page.goto("/match");
    const banner = page.getByTestId("connection-status");
    const retry = banner.getByRole("button", { name: "重新加载资源" });
    const failed = { ready: false, progress: 0, cached: null };
    const ranges = () =>
      requests
        .filter(({ file }) => file === "cards.cdb")
        .map(({ range }) => range);
    const attempt = [
      "bytes=0-4999999",
      `bytes=5000000-${release.length - 1}`,
      undefined,
    ];
    const expectFailure = async (count: number) => {
      await expect.poll(() => ranges().length).toBe(3 * count);
      await expect(banner).toHaveCount(1);
      await expect(banner).toContainText("下载期间资源已更新");
      expect(await initializationState(page)).toEqual(failed);
    };
    await expectFailure(1);
    await banner.getByRole("button", { name: "复制诊断编号" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(await banner.locator("code").innerText());
    await retry.click();
    await expectFailure(2);
    await retry.click();
    await expectFailure(3);
    await expect(page.getByTestId("site-entrance")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("failure.png") });
    const retryFromMenu = async () => {
      await banner.getByRole("button", { name: "知道了" }).click();
      await expect(banner).toHaveCount(0);
      expect(await initializationState(page)).toEqual(failed);
      await page.getByTestId("match-mode-appearance").click();
      await expect(page.getByTestId("sleeve-slot-meMain")).toBeVisible();
      await page.getByRole("button", { name: "完成" }).click();
      await page.getByRole("button", { name: "账号菜单" }).click();
      const action = page.getByRole("menuitem", { name: "重新加载资源" });
      await expect(action).toBeVisible();
      await expect(banner).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("menu.png") });
      await action.click();
    };
    if (via === "account menu") {
      await retryFromMenu();
      await expectFailure(4);
    }
    state.recovery = "ok";
    if (via === "account menu") await retryFromMenu();
    else await retry.click();
    await expect
      .poll(() => initializationState(page))
      .toEqual({
        ready: true,
        progress: 1,
        cached: Array.from(createHash("sha256").update(release).digest()),
      });
    await expect(banner).toHaveCount(0);
    expect(ranges()).toEqual(
      Array(via === "account menu" ? 5 : 4)
        .fill(attempt)
        .flat(),
    );
    expect(
      requests.filter(({ file }) => file === "test-release.cdb"),
    ).toHaveLength(1);
    await searchReleaseCard(page);
    expect(navigations).toBe(1);
    await page.screenshot({ path: info.outputPath("search.png") });
  });
}

test("waits for the pending database before offering a retry after a WASM failure", async ({
  page,
}) => {
  const { requests } = await databaseRoutes(page);
  await page.route("**/sql-wasm.wasm", (route) =>
    route.fulfill({ status: 503 }),
  );
  const pending = Promise.withResolvers<void>();
  await page.route(/\/test-release\.cdb\?/, async (route) => {
    await pending.promise;
    await route.fallback();
  });
  await page.goto("/match");
  // The release database has finished, but the prerelease request is still outstanding.
  await expect
    .poll(async () => (await initializationState(page)).cached)
    .not.toBeNull();
  const banner = page.getByTestId("connection-status");
  await expect(banner).toHaveCount(0);
  pending.resolve();
  await expect(banner).toContainText("HTTP 503");
  expect((await initializationState(page)).progress).toBe(0);
  await page.unroute("**/sql-wasm.wasm");
  await banner.getByRole("button", { name: "重新加载资源" }).click();
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  expect(requests).toHaveLength(3);
});

test("a failed room initialization can be dismissed and retried without a second connection error", async ({
  page,
}) => {
  const { state } = await databaseRoutes(page);
  state.mismatch = "etag";
  await page.goto("/match");
  const banner = page.getByTestId("connection-status");
  const dismiss = banner.getByRole("button", { name: "知道了" });
  await dismiss.click();
  await page.getByTestId("match-mode-custom-room").click();
  await page.getByTestId("match-modal-join").click();
  await expect(banner).toContainText("下载期间资源已更新");
  await expect(banner).toHaveAttribute("data-phase", "idle");
  await dismiss.click();
  await expect(banner).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "关闭" }).click();
  await expect(page.getByTestId("match-modal-join")).toBeHidden();
  state.mismatch = false;
  await page.getByRole("button", { name: "账号菜单" }).hover();
  await page.getByRole("menuitem", { name: "重新加载资源" }).click();
  await expect
    .poll(async () => (await initializationState(page)).ready)
    .toBe(true);
  await expect(banner).toHaveCount(0);
  await expect(page).toHaveURL(/\/match$/);
});

test("dismissing a resource failure keeps independent connection controls", async ({
  page,
}) => {
  const { state } = await databaseRoutes(page);
  state.mismatch = "etag";
  await page.goto("/match");
  const banner = page.getByTestId("connection-status");
  await expect(banner).toContainText("下载期间资源已更新");
  await page.evaluate(async () => {
    const { connectionStore } = await import("/src/stores/connectionStore.ts");
    connectionStore.set("error", "连接失败");
  });
  await banner.getByRole("button", { name: "知道了" }).click();
  await expect(banner).toHaveText(/连接失败/);
  await expect(banner.getByRole("button", { name: "返回重试" })).toBeVisible();
  await expect(banner.getByRole("button", { name: "知道了" })).toHaveCount(0);
  expect((await initializationState(page)).ready).toBe(false);
});

test("offline notices cannot dismiss a pending resource failure", async ({
  page,
  context,
}) => {
  const { state } = await databaseRoutes(page);
  state.mismatch = "etag";
  await page.goto("/match");
  const banner = page.getByTestId("connection-status");
  await expect(banner).toContainText("下载期间资源已更新");
  const id = await banner.locator("code").innerText();
  await context.setOffline(true);
  await expect(banner).toContainText("网络不可用");
  await expect(banner.locator("code")).toHaveCount(0);
  await expect(
    banner.getByRole("button", { name: /知道了|重新加载资源/ }),
  ).toHaveCount(0);
  await context.setOffline(false);
  await expect(banner).toContainText("下载期间资源已更新");
  await expect(banner.locator("code")).toHaveText(id);
  await banner.getByRole("button", { name: "知道了" }).click();
  await expect(banner).toHaveCount(0);
  await context.setOffline(true);
  await expect(banner).toContainText("网络不可用");
  await context.setOffline(false);
  await expect(banner).toHaveCount(0);
  expect((await initializationState(page)).ready).toBe(false);
});

test("keeps only the current replay ZIP and never falls back across builds", async ({
  page,
}) => {
  const load = (build: string) =>
    page.evaluate(
      async (path) => {
        const modulePath = "/src/infra/resourceCache.ts";
        const { cachedBinary } = await import(modulePath);
        const bytes = await cachedBinary(path, { cacheSlot: "replay-scripts" });
        return new TextDecoder().decode(bytes);
      },
      "/assets/" + build + "/script-zip/script.zip",
    );
  let online = true;
  await page.route("**/script-zip/script.zip", (route) =>
    online
      ? route.fulfill({
          body: new URL(route.request().url()).pathname.split("/")[2],
        })
      : route.fulfill({ status: 503 }),
  );
  expect(await load("first")).toBe("first");
  online = false;
  expect(await load("first")).toBe("first");
  await expect(load("second")).rejects.toThrow();
  online = true;
  expect(await load("second")).toBe("second");
  online = false;
  expect(await load("second")).toBe("second");
  await expect(load("first")).rejects.toThrow();
});
