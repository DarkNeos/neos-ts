import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import {
  finishedReplayFixture,
  localReplayResources,
} from "../helpers/localReplayResources";
import { mockLobbyResources } from "./helpers/lobbyResources";
import { uploadReplay } from "./helpers/replay";

const origin = "https://replays.example";
const replayPath = "tests/e2e/fixtures/replays/1/replay.yrp3d";
const link = (url: string) => "/replay?" + new URLSearchParams({ url });
const direct = origin + "/game.yrp3d?key=a%2Fb%26c+%2B&part=1&part=2";

test.beforeEach(async ({ page }) => {
  await mockLobbyResources(page);
  await page.route("**/api/v0/idChangelog.jsonp", (route) =>
    route.fulfill({ path: "tests/e2e/fixtures/replays/idChangelog.json" }),
  );
});

async function expectPlayback(page: Page) {
  await expect(page).toHaveURL(/\/duel$/);
  const toggle = page.getByTestId("replay-toggle");
  await expect(toggle).toHaveAttribute("data-replay-paused", "false");
  const index = async () =>
    Number(await toggle.getAttribute("data-replay-index"));
  const initial = await index();
  await expect(page.getByTestId("duel-card").first()).toBeVisible();
  await expect.poll(index).toBeGreaterThan(initial);
}

async function returnToLobby(page: Page) {
  await page.getByRole("button", { name: "返回大厅" }).click();
  await expect(page.getByRole("heading", { name: "决斗大厅" })).toBeVisible();
  await expect(page).toHaveURL(/\/match$/);
}

for (const extension of ["yrp", "yrp2", "yrp3d"]) {
  test(
    "autoplays a cross-origin ." + extension + " with its original query",
    async ({ page, baseURL }) => {
      const url = direct.replace(".yrp3d", "." + extension);
      const resources = await localReplayResources();
      const body =
        extension === "yrp3d"
          ? await readFile(replayPath)
          : Buffer.from(
              await finishedReplayFixture(resources, {
                yrp2: extension === "yrp2",
              }),
            );
      await page.route("**/script-zip/script.zip", (route) =>
        route.fulfill({ body: Buffer.from(resources.scripts[0]) }),
      );
      const requests: string[] = [];
      await page.route(origin + "/**", (route) => {
        requests.push(route.request().url());
        return route.fulfill({
          headers: { "access-control-allow-origin": new URL(baseURL!).origin },
          body,
        });
      });
      await page.goto(link(url), { waitUntil: "domcontentloaded" });
      await expectPlayback(page);
      expect(requests).toEqual([url]);
    },
  );
}

test("Chrome blocks the same 200 replay without CORS permission", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Requires Chrome DevTools Protocol");
  // Playwright's route.fulfill automatically adds Access-Control-Allow-Origin.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern: origin + "/*" }] });
  let replayId: string | undefined;
  let corsError: string | undefined;
  cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
    if (request.url === direct) replayId = requestId;
  });
  cdp.on("Network.loadingFailed", ({ requestId, corsErrorStatus }) => {
    if (requestId === replayId) corsError = corsErrorStatus?.corsError;
  });
  const body = await readFile(replayPath, "base64");
  cdp.on("Fetch.requestPaused", ({ requestId }) =>
    cdp.send("Fetch.fulfillRequest", { requestId, responseCode: 200, body }),
  );
  await page.goto(link(direct), { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("alert")).toContainText("无法下载录像");
  await expect.poll(() => corsError).toBe("MissingAllowOriginHeader");
  await returnToLobby(page);
});

test("invalid links do not request a replay", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().includes("bad.yrp") &&
      request.resourceType() !== "document"
    )
      requests.push(request.url());
  });
  for (const entry of [
    "/replay",
    link("bad.yrp"),
    link("http://replays.example/bad.yrp"),
    link("file:///bad.yrp"),
  ]) {
    await page.goto(entry, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("alert")).toContainText("HTTPS");
    await expect(page).toHaveURL(entry);
  }
  expect(requests).toEqual([]);
  await returnToLobby(page);
});

test("offers local playback for oversized replay links", async ({ page }) => {
  await page.route(origin + "/**", (route) =>
    route.fulfill({
      headers: { "content-length": String(32 * 1024 * 1024 + 1) },
      path: replayPath,
    }),
  );
  await page.goto(link(direct), { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("alert")).toContainText("录像超过 32 MiB");
  await returnToLobby(page);
});

for (const failure of ["404", "network", "damaged"]) {
  test("stays out of the duel on " + failure, async ({ page }) => {
    await page.route(origin + "/**", (route) => {
      if (failure === "network") return route.abort();
      if (failure === "404")
        return route.fulfill({ status: 404, path: replayPath });
      return route.fulfill({ body: "damaged" });
    });
    await page.goto(link(direct), { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("alert")).toContainText(
      failure === "damaged" ? "无法播放" : "无法下载",
    );
    await expect(page).toHaveURL(link(direct));
    await returnToLobby(page);
  });
}

for (const stage of ["download", "import"]) {
  test("leaving during " + stage + " cancels playback", async ({ page }) => {
    const pending = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const hold = () => {
      pending.resolve();
      return resume.promise;
    };
    await page.route(origin + "/**", async (route) => {
      if (stage === "download") await hold();
      await route.fulfill({ path: replayPath });
    });
    if (stage === "import") {
      await page.route("**/cards.cdb", async (route) => {
        await hold();
        await route.fallback();
      });
    }
    await page.goto(link(direct), { waitUntil: "domcontentloaded" });
    await pending.promise;
    await expect(page.getByRole("status")).toContainText(
      stage === "download" ? "正在下载录像" : "正在加载卡片数据库",
    );
    await returnToLobby(page);
    resume.resolve();
    await expect(
      page.getByRole("button", { name: /MC竞技匹配/ }),
    ).toBeEnabled();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/match$/);
    await page.getByText("录像回放", { exact: true }).click();
    await expect(page.getByRole("button", { name: "开始回放" })).toBeDisabled();
  });
}

test("the lobby still accepts a local replay", async ({ page }) => {
  await uploadReplay(page, replayPath);
  await expectPlayback(page);
});
