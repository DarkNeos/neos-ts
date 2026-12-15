import { expect, type Page, test } from "@playwright/test";

import {
  CTOS_HS_READY,
  CTOS_JOIN_GAME,
  CTOS_PLAYER_INFO,
  CTOS_UPDATE_DECK,
} from "../../../src/api/ocgcore/ocgAdapter/protoDecl";

import {
  chooseRockPaperScissors,
  chooseSelectableMainMonsterZone,
  chooseTurnPlayer,
  clickCardAction,
  createCustomRoom,
  duelCard,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  readYdkDeck,
  readyAndStartDuel,
  surrenderAndClosePage,
} from "../helpers/live";

async function endTurn(page: Page) {
  await page.getByTestId("duel-phase-select").click();
  await page.getByTestId("duel-phase-end").click();
}

test("resume the same live seat after suspension and send a legal action", async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.skip(!LIVE_E2E_ENABLED, "Requires two live Koishi seats.");
  test.setTimeout(180_000);
  const opponent = await browser.newPage({ baseURL });
  await page.setViewportSize({ width: 390, height: 844 });
  const deck = await readYdkDeck(
    "tests/e2e/fixtures/live/decks/select-place.ydk",
    "Resume",
  );
  const connections: number[][] = [];
  page.on("websocket", (ws) => {
    if (!ws.url().startsWith("wss:")) return;
    const sent: number[] = [];
    connections.push(sent);
    ws.on("framesent", ({ payload }) => {
      if (Buffer.isBuffer(payload)) sent.push(payload[2]);
    });
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { value: true });
    const Native = WebSocket;
    window.WebSocket = class extends Native {
      constructor(...args: ConstructorParameters<typeof WebSocket>) {
        super(...args);
        if (this.url.startsWith("wss:"))
          window.suspendSocket = () => this.close();
      }
    };
  });
  const roomPassword = "NS,NC,TIME0#" + Date.now().toString(36);
  try {
    await Promise.all(
      [page, opponent].map((p) => installOnlyLiveDeck(p, deck)),
    );
    await createCustomRoom(page, { roomPassword });
    await createCustomRoom(opponent, { roomPassword });
    await opponent.getByTestId("waitroom-ready-toggle").click();
    await readyAndStartDuel(page);
    await Promise.all([
      chooseRockPaperScissors(page, "paper"),
      chooseRockPaperScissors(opponent, "rock"),
    ]);
    await chooseTurnPlayer(page, "second");
    await expectMyTurn(opponent, 30_000);
    await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
    await page.screenshot({ path: info.outputPath("before.png") });
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      window.suspendSocket();
    });
    await expect(page.getByTestId("session-unavailable")).toBeVisible();
    await clickCardAction(
      opponent,
      duelCard(opponent, { zone: "HAND", code: 15025844 }).first(),
      "summon",
    );
    await chooseSelectableMainMonsterZone(opponent, {
      controller: 0,
      sequence: 2,
    });
    await expect(
      duelCard(opponent, { zone: "MZONE", code: 15025844 }),
    ).toBeVisible();
    expect(connections).toHaveLength(1);
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
      window.dispatchEvent(new Event("focus"));
    });
    await expect(duelCard(page, { zone: "MZONE", code: 15025844 })).toBeVisible(
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
    await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
    await expect(duelCard(page, { zone: "HAND", code: 15025844 })).toHaveCount(
      5,
    );
    await expect(page.getByTestId("duel-player-life")).toHaveCount(2);
    for (const bar of await page.getByTestId("duel-player-life").all())
      await expect(bar).toHaveAttribute("data-life", "8000");
    expect(connections).toHaveLength(2);
    expect(connections[1].slice(0, 3)).toEqual([
      CTOS_PLAYER_INFO,
      CTOS_JOIN_GAME,
      CTOS_UPDATE_DECK,
    ]);
    expect(connections[1]).not.toContain(CTOS_HS_READY);
    await page.screenshot({ path: info.outputPath("resumed.png") });
    await endTurn(opponent);
    await expectMyTurn(page, 30_000);
    await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 2");
    // Lose a second transport with an active command. The restored prompt must
    // target the new socket, without advancing the same turn twice.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      window.suspendSocket();
    });
    await expect(page.getByTestId("session-unavailable")).toBeVisible();
    await expect(page.getByTestId("duel-phase-select")).toBeDisabled();
    await page.screenshot({ path: info.outputPath("phase-disabled.png") });
    await page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expectMyTurn(page, 30_000);
    await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
    expect(connections).toHaveLength(3);
    await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 2");
    await page.screenshot({ path: info.outputPath("command.png") });
    await endTurn(page);
    await expectMyTurn(opponent, 30_000);
    await expect(opponent.getByTestId("duel-phase-turn")).toHaveText("TURN 3");
    await opponent.screenshot({ path: info.outputPath("opponent.png") });
    await surrenderAndClosePage(page);
  } finally {
    await opponent.close();
  }
});
