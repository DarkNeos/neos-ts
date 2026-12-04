import { expect, type Page, test } from "@playwright/test";
import initSqlJs from "sql.js";

let database: Buffer;

test.beforeAll(async () => {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER, type INTEGER); CREATE TABLE texts (id INTEGER, name TEXT, desc TEXT);",
  );
  database = Buffer.from(db.export());
  db.close();
});

async function setup(page: Page) {
  await page.route("**/ygopro-super-pre/data/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await page.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: database }),
  );
  await page.route("**/*.conf", (route) => route.fulfill({ body: "" }));
  await page.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/match");
  await expect(page.getByTestId("match-deck-select")).toBeVisible();
  await page.clock.install({ time: new Date("2026-10-24T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-10-24T00:00:01Z"));
  await page.evaluate(async () => {
    // 只统计 LifeBar 发起的计时任务，避免把路由或连接检测混入结果。
    const pending = new Set<number>();
    let scheduled = 0;
    let callbacks = 0;
    const timeout = window.setTimeout.bind(window);
    const interval = window.setInterval.bind(window);
    const clearTimeout = window.clearTimeout.bind(window);
    const clearInterval = window.clearInterval.bind(window);
    const wrap = (repeat: boolean) =>
      ((callback, delay, ...args) => {
        const start = repeat ? interval : timeout;
        if (
          typeof callback !== "function" ||
          !new Error().stack?.includes("/LifeBar/")
        )
          return start(callback, delay, ...args);
        scheduled++;
        const id = start(() => {
          if (!repeat) pending.delete(id);
          callbacks++;
          callback(...args);
        }, delay);
        pending.add(id);
        return id;
      }) as typeof window.setTimeout;
    window.setTimeout = wrap(false);
    window.setInterval = wrap(true);
    window.clearTimeout = (id) => {
      pending.delete(id);
      clearTimeout(id);
    };
    window.clearInterval = (id) => {
      pending.delete(id);
      clearInterval(id);
    };
    window.__readClockProbe = () => ({
      scheduled,
      callbacks,
      pending: pending.size,
    });

    const { initUIContainer } = await import("/src/container/compat.ts");
    const { matStore, roomStore } = await import("/src/stores/index.ts");
    initUIContainer({
      isClosed: () => false,
      close: () => {},
      ws: { readyState: WebSocket.OPEN, send: () => {} },
    });
    matStore.selfType = 1;
    matStore.currentPlayer = 0;
    roomStore.timeLimit = 120;
    history.pushState({}, "", "/duel");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page.getByTestId("duel-toolbar")).toBeVisible();
}

const probe = (page: Page) => page.evaluate(() => window.__readClockProbe());
const timer = (page: Page, player = "me") =>
  page
    .locator(`[data-testid="duel-player-timer"][data-player="${player}"]`)
    .getByRole("progressbar");

async function syncClock(page: Page, player: number, seconds: number) {
  await page.evaluate(
    async ({ player, seconds }) => {
      const { matStore } = await import("/src/stores/index.ts");
      matStore.timeLimits.set(player, seconds);
    },
    { player, seconds },
  );
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: hidden,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("clock only schedules whole-second changes and stops after pause or zero", async ({
  page,
}) => {
  await setup(page);
  await page.clock.runFor(5000);
  expect(await probe(page)).toEqual({
    scheduled: 0,
    callbacks: 0,
    pending: 0,
  });

  await page.clock.runFor(250);
  await syncClock(page, 0, 120);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "02:00");
  await expect.poll(async () => (await probe(page)).pending).toBe(1);
  await page.clock.runFor(999);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "02:00");
  expect((await probe(page)).callbacks).toBe(0);
  await page.clock.runFor(1);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "01:59");
  expect((await probe(page)).callbacks).toBe(1);
  await page.clock.runFor(2000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "01:57");
  expect((await probe(page)).callbacks).toBe(3);

  await page.evaluate(async () => {
    const { matStore } = await import("/src/stores/index.ts");
    matStore.stopClock();
  });
  await expect.poll(async () => (await probe(page)).pending).toBe(0);
  await page.clock.runFor(5000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "01:57");
  expect((await probe(page)).callbacks).toBe(3);

  await syncClock(page, 1, 3);
  await expect(timer(page, "op")).toHaveAttribute("aria-valuetext", "00:03");
  await expect.poll(async () => (await probe(page)).pending).toBe(1);
  await page.clock.runFor(3000);
  await expect(timer(page, "op")).toHaveAttribute("aria-valuetext", "00:00");
  expect((await probe(page)).callbacks).toBe(6);
  expect((await probe(page)).pending).toBe(0);
  await page.clock.runFor(5000);
  expect((await probe(page)).callbacks).toBe(6);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "01:57");
});

test("background clock uses no timer and resumes from the server baseline", async ({
  page,
}) => {
  await setup(page);
  await syncClock(page, 0, 10);
  await expect.poll(async () => (await probe(page)).pending).toBe(1);
  await page.clock.runFor(2000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:08");
  await setHidden(page, true);
  expect((await probe(page)).pending).toBe(0);
  await page.clock.runFor(5000);
  expect((await probe(page)).callbacks).toBe(2);
  await setHidden(page, false);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:03");
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("pageshow"));
  });
  expect((await probe(page)).pending).toBe(1);
  await page.clock.runFor(3000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:00");
  expect((await probe(page)).callbacks).toBe(5);
  expect((await probe(page)).pending).toBe(0);

  await setHidden(page, true);
  await syncClock(page, 1, 30);
  await page.clock.runFor(12_000);
  expect((await probe(page)).callbacks).toBe(5);
  expect((await probe(page)).pending).toBe(0);
  await setHidden(page, false);
  await expect(timer(page, "op")).toHaveAttribute("aria-valuetext", "00:18");
  expect((await probe(page)).pending).toBe(1);
});

test("replay and unlimited clocks stay idle and live resynchronization restarts once", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    const { replayStore } = await import("/src/stores/index.ts");
    replayStore.isReplay = true;
  });
  await syncClock(page, 0, 30);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "回放不计时");
  await page.clock.runFor(5000);
  expect((await probe(page)).callbacks).toBe(0);
  expect((await probe(page)).pending).toBe(0);

  await page.evaluate(async () => {
    const { matStore, replayStore } = await import("/src/stores/index.ts");
    replayStore.isReplay = false;
    matStore.timeLimits.set(0, 20);
  });
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:20");
  await expect.poll(async () => (await probe(page)).pending).toBe(1);
  await page.clock.runFor(1000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:19");
  expect((await probe(page)).callbacks).toBe(1);
  await syncClock(page, 0, 40);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:40");
  expect((await probe(page)).pending).toBe(1);
  await page.clock.runFor(1000);
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "00:39");
  expect((await probe(page)).callbacks).toBe(2);

  await page.evaluate(async () => {
    const { matStore, roomStore } = await import("/src/stores/index.ts");
    matStore.stopClock();
    matStore.timeLimits.limit = 0;
    roomStore.timeLimit = 0;
    matStore.timeLimits.set(0, 0);
  });
  await expect(timer(page)).toHaveAttribute("aria-valuetext", "不限时");
  await expect.poll(async () => (await probe(page)).pending).toBe(0);
  await page.clock.runFor(5000);
  expect((await probe(page)).callbacks).toBe(2);
});
