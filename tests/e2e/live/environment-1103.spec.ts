import WebSocket from "ws";
import initSqlJs from "sql.js";

import { expect, type BrowserContext, type Page, test } from "@playwright/test";

import {
  completeDuelStartSelections,
  duelCard,
  expectDuelStarted,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  normalSummonToMainMonsterZone,
} from "../helpers/live";

// Forty unique Normal Monsters from the 1103 card pool. Their simple effects
// leave the turn flow deterministic while still exercising real deck checks.
const DECK = [
  69247929, 14898067, 11091375, 35052053, 79182538, 49881766, 91731841,
  97127906, 69140099, 37265642, 90582719, 49003308, 5464695, 7359741, 30532390,
  14531242, 12493482, 97590748, 58831685, 7459013, 42071342, 11321183, 16587243,
  11987744, 23771716, 38445524, 11813953, 62651957, 23115241, 24530661,
  23635815, 50930991, 84696266, 39256679, 96005454, 97240270, 5053103, 5388481,
  78861134, 84620194,
] as const;

/**
 * The live server allows the production Neos origin but rejects a localhost
 * origin. Keep the browser at localhost while the test relay opens the exact
 * endpoint with the allowed origin, including its `/neos` path.
 */
async function bridge1103(context: BrowserContext) {
  await context.routeWebSocket("wss://ws.ocg1103nexus.com/neos", (route) => {
    const upstream = new WebSocket("wss://ws.ocg1103nexus.com/neos", {
      origin: "https://neos.moecube.com",
      handshakeTimeout: 20000,
    });
    const pending: (string | Buffer)[] = [];
    route.onMessage((message) => {
      if (upstream.readyState === WebSocket.OPEN) upstream.send(message);
      else pending.push(message);
    });
    upstream.on("open", () => {
      for (const message of pending) upstream.send(message);
      pending.length = 0;
    });
    upstream.on("message", (data) => route.send(data));
    upstream.on("unexpected-response", (_request, response) => {
      response.resume();
      route.close();
    });
    upstream.on("close", () => route.close());
    upstream.on("error", () => route.close());
    route.onClose(() => upstream.close());
  });
}

function usesAllowedLocalOrigin() {
  const url = new URL(
    process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4173",
  );
  return (
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(url.hostname) &&
    ["4173", "5173"].includes(url.port)
  );
}

/** Avoid a production card-download dependency while keeping exact deck codes. */
async function mockCardResources(context: BrowserContext) {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE datas (id INTEGER PRIMARY KEY, ot INTEGER, alias INTEGER, setcode INTEGER, type INTEGER, atk INTEGER, def INTEGER, level INTEGER, race INTEGER, attribute INTEGER, category INTEGER); CREATE TABLE texts (id INTEGER PRIMARY KEY, name TEXT, desc TEXT);",
  );
  for (const code of DECK) {
    db.run(
      "INSERT INTO datas VALUES (?, 3, 0, 0, 17, 1800, 1000, 4, 8192, 16, 0)",
      [code],
    );
    db.run("INSERT INTO texts VALUES (?, ?, '')", [code, `1103 E2E ${code}`]);
  }
  const database = db.export();
  db.close();

  await context.route("**/version.txt", (route) =>
    route.fulfill({ body: "1792173550" }),
  );
  await context.route(/\.cdb(?:\?.*)?$/, (route) =>
    route.fulfill({ body: Buffer.from(database) }),
  );
  await context.route("**/*.conf", (route) =>
    route.fulfill({ body: "!system 1211 确认" }),
  );
  await context.route(/\/test-release-v2\.json(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await context.route("**/api/mdpro3/**", (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: route.request().url().includes("/deck/list")
          ? { records: [], total: 0 }
          : [],
      },
    }),
  );
}

async function pick1103(page: Page) {
  await page.getByTestId("match-modal-server").click();
  await page
    .locator(".neos-select-item-option")
    .filter({ hasText: "1103环境" })
    .click();
}

async function enter1103(page: Page, player: string, room: string) {
  await page.goto("/match", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("match-mode-custom-room")).toBeVisible({
    timeout: 120000,
  });
  await page.getByTestId("match-mode-custom-room").click();
  await pick1103(page);
  await expect(page.getByTestId("match-modal-server-address")).toHaveValue(
    "wss://ws.ocg1103nexus.com/neos",
  );
  await page.getByTestId("match-modal-player").fill(player);
  await page.getByTestId("match-modal-password").fill(room);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.getByTestId("match-modal-join").click();
    try {
      await expect(page).toHaveURL(/\/waitroom/, { timeout: 30000 });
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await expect(page.getByTestId("match-modal-join")).toBeEnabled({
        timeout: 30000,
      });
      await page.waitForTimeout(1500);
    }
  }
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-name",
    player,
    { timeout: 60000 },
  );
}

async function makeReady(page: Page) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const me = page.getByTestId("waitroom-player-me");
    if ((await me.getAttribute("data-player-ready")) === "true") return;
    await page.getByTestId("waitroom-ready-toggle").click();
    try {
      await expect(me).toHaveAttribute("data-player-ready", "true", {
        timeout: 4000,
      });
      return;
    } catch {
      // The deck sync can send a late not-ready state after the first click.
    }
  }
  await expect(page.getByTestId("waitroom-player-me")).toHaveAttribute(
    "data-player-ready",
    "true",
  );
}

async function chooseEndPhase(page: Page) {
  const phaseSelect = page.getByTestId("duel-phase-select");
  await expect(phaseSelect).toBeEnabled({ timeout: 60000 });
  await phaseSelect.click({ timeout: 10000 });
  await page
    .locator('[data-testid="duel-phase-end"]:visible')
    .last()
    .click({ timeout: 10000 });
}

test.describe("live 1103 environment", () => {
  test.skip(
    !LIVE_E2E_ENABLED,
    "Set PLAYWRIGHT_LIVE=1 to run tests against the real 1103 server.",
  );

  test("two players prepare, choose turn order, chat and play turns", async ({
    context,
  }, testInfo) => {
    testInfo.setTimeout(Number(process.env.LIVE_E2E_TIMEOUT ?? 300000));
    await mockCardResources(context);
    if (!usesAllowedLocalOrigin()) await bridge1103(context);

    const suffix = `${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const playerA = `n1103a${suffix}`.slice(0, 19);
    const playerB = `n1103b${suffix}`.slice(0, 19);
    const room = `r1103-${suffix}`.slice(0, 20);
    const chatMessage = `1103-live-${suffix}`;

    const pageA = await context.newPage();
    await installOnlyLiveDeck(pageA, {
      deckName: "1103 E2E Normal",
      main: [...DECK],
      extra: [],
      side: [],
    });
    const pageB = await context.newPage();

    await enter1103(pageA, playerA, room);
    await enter1103(pageB, playerB, room);

    await expect(pageA.getByTestId("waitroom-player-op")).toHaveAttribute(
      "data-player-name",
      playerB,
      { timeout: 60000 },
    );
    await expect(pageB.getByTestId("waitroom-player-op")).toHaveAttribute(
      "data-player-name",
      playerA,
      { timeout: 60000 },
    );
    const roomInfo = await pageA.evaluate(async () => {
      const { roomStore } = await import("/src/stores/index.ts");
      return {
        lflist: roomStore.lflist,
        mode: roomStore.mode,
        timeLimit: roomStore.timeLimit,
      };
    });
    expect(roomInfo).toEqual({
      lflist: 0x73ec4051,
      mode: 0,
      timeLimit: 180,
    });

    await Promise.all([makeReady(pageA), makeReady(pageB)]);
    await expect(pageA.getByTestId("waitroom-player-op")).toHaveAttribute(
      "data-player-ready",
      "true",
      { timeout: 60000 },
    );
    await expect(pageA.getByTestId("waitroom-start")).toHaveAttribute(
      "aria-disabled",
      "false",
      { timeout: 30000 },
    );
    await pageA.getByTestId("waitroom-start").click();

    await Promise.all([
      completeDuelStartSelections(pageA, { mora: "rock", tp: "first" }),
      completeDuelStartSelections(pageB, {
        mora: "scissors",
        tp: "second",
      }),
    ]);
    await Promise.all([expectDuelStarted(pageA), expectDuelStarted(pageB)]);

    await Promise.all([
      pageA.getByRole("button", { name: "聊天室", exact: true }).click(),
      pageB.getByRole("button", { name: "聊天室", exact: true }).click(),
    ]);
    await pageA.locator(".duel-chat textarea").fill(chatMessage);
    await pageA.locator(".duel-chat textarea").press("Enter");
    await expect(pageB.locator(".duel-chat")).toContainText(chatMessage, {
      timeout: 30000,
    });
    await Promise.all([
      pageA.locator(".duel-chat .neos-drawer-close").click(),
      pageB.locator(".duel-chat .neos-drawer-close").click(),
    ]);
    await expect(pageA.locator(".duel-chat textarea")).toBeHidden();
    await expect(pageB.locator(".duel-chat textarea")).toBeHidden();

    await expectMyTurn(pageA, 60000);
    const handCard = duelCard(pageA, {
      zone: "HAND",
      idleAction: "SUMMON",
    }).first();
    await expect(handCard).toBeVisible({ timeout: 60000 });
    const cardCode = Number(await handCard.getAttribute("data-card-code"));
    expect(cardCode).toBeGreaterThan(0);
    await normalSummonToMainMonsterZone(pageA, {
      cardCode,
      sequence: 2,
    });
    const close = pageA.locator(".neos-drawer-close:visible").last();
    if (await close.isVisible().catch(() => false)) await close.click();
    await expectMyTurn(pageA, 60000);
    await chooseEndPhase(pageA);

    await pageB.bringToFront();
    await expectMyTurn(pageB, 60000);
    const secondHandCard = duelCard(pageB, {
      zone: "HAND",
      idleAction: "SUMMON",
    }).first();
    await expect(secondHandCard).toBeVisible({ timeout: 60000 });
    const secondCode = Number(
      await secondHandCard.getAttribute("data-card-code"),
    );
    expect(secondCode).toBeGreaterThan(0);
    await normalSummonToMainMonsterZone(pageB, {
      cardCode: secondCode,
      sequence: 2,
    });
    await expect(
      duelCard(pageB, { code: secondCode, zone: "MZONE" }).first(),
    ).toBeVisible({ timeout: 30000 });
    await expect(pageB.getByTestId("duel-phase-turn")).toHaveText(/TURN 2/);
  });
});
