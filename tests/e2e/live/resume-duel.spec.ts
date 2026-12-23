import {
  expect,
  type Page,
  test,
  type WebSocket as Socket,
} from "@playwright/test";

import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";
import {
  CTOS_HS_READY,
  CTOS_JOIN_GAME,
  CTOS_PLAYER_INFO,
  CTOS_RESPONSE,
  CTOS_UPDATE_DECK,
  STOC_TYPE_CHANGE,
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

interface Transport {
  socket: Socket;
  sent: number[];
  responses: number[];
  seat?: number;
}

async function endTurn(page: Page) {
  await page.getByTestId("duel-phase-select").click();
  await page.getByTestId("duel-phase-end").click();
}

for (const standalone of [false, true]) {
  test(`resume the same live seat after ${
    standalone ? "suspension" : "a foreground outage"
  } and send a legal action`, async ({ page, browser, baseURL }, info) => {
    test.skip(!LIVE_E2E_ENABLED, "Requires two live Koishi seats.");
    test.setTimeout(180_000);
    const opponent = await browser.newPage({ baseURL });
    await page.setViewportSize({ width: 390, height: 844 });
    const deck = await readYdkDeck(
      "tests/e2e/fixtures/live/decks/select-place.ydk",
      "Resume",
    );
    const connections: Transport[] = [];
    page.on("websocket", (socket) => {
      if (!socket.url().startsWith("wss:")) return;
      const transport: Transport = { socket, sent: [], responses: [] };
      connections.push(transport);
      socket.on("framereceived", ({ payload }) => {
        if (!Buffer.isBuffer(payload)) return;
        for (const packet of YgoProPacket.deserialize(
          Uint8Array.from(payload).buffer,
        )) {
          if (packet.proto === STOC_TYPE_CHANGE)
            transport.seat = packet.exData[0] & 15;
        }
      });
      socket.on("framesent", ({ payload }) => {
        if (!Buffer.isBuffer(payload)) return;
        transport.sent.push(payload[2]);
        if (payload[2] === CTOS_RESPONSE)
          transport.responses.push(payload.readInt32LE(3));
      });
    });
    await page.addInitScript((standalone) => {
      if (standalone)
        Object.defineProperty(navigator, "standalone", { value: true });
      const Native = WebSocket;
      window.WebSocket = class extends Native {
        constructor(...args: ConstructorParameters<typeof WebSocket>) {
          super(...args);
          if (this.url.startsWith("wss:"))
            window.suspendSocket = () => this.close();
        }
      };
    }, standalone);

    const resume = page.getByRole("button", { name: "恢复原对局" });
    async function disconnect() {
      const { socket } = connections.at(-1)!;
      if (standalone) {
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", {
            value: true,
            configurable: true,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        });
      } else await page.context().setOffline(true);
      // Browser offline emulation alone may leave existing WebSockets open.
      await page.evaluate(() => window.suspendSocket());
      await expect.poll(() => socket.isClosed()).toBe(true);
      await expect(page.getByTestId("session-unavailable")).toBeVisible();
      await expect(resume).toHaveCount(0);
    }
    async function reconnect() {
      if (standalone) {
        await page.evaluate(() => {
          delete document.hidden;
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(
            new PageTransitionEvent("pageshow", { persisted: true }),
          );
          window.dispatchEvent(new Event("focus"));
        });
      } else {
        await page.context().setOffline(false);
        await expect(resume).toBeVisible();
        await page.screenshot({
          path: info.outputPath(`reconnect-${connections.length}.png`),
        });
        await resume.click();
      }
    }

    const roomPassword = "NS,NC,TIME0#" + Date.now().toString(36);
    try {
      await Promise.all(
        [page, opponent].map((p) => installOnlyLiveDeck(p, deck)),
      );
      const me = await createCustomRoom(page, { roomPassword });
      const other = await createCustomRoom(opponent, { roomPassword });
      await opponent.getByTestId("waitroom-ready-toggle").click();
      await readyAndStartDuel(page);
      await Promise.all([
        chooseRockPaperScissors(page, "paper"),
        chooseRockPaperScissors(opponent, "rock"),
      ]);
      await chooseTurnPlayer(page, "second");
      await expectMyTurn(opponent, 30_000);
      await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
      const phase = page.getByTestId("duel-phase-select");
      const hand = duelCard(page, { zone: "HAND", code: 15025844 });
      const field = duelCard(page, { zone: "MZONE", code: 15025844 });
      const life = page.getByTestId("duel-player-life");
      async function checkBoard(cards: number) {
        await expect(page).toHaveURL(/\/duel$/);
        await expect(phase).toHaveAttribute("data-current-phase", "main1");
        await expect(hand).toHaveCount(cards);
        await expect(life).toHaveCount(2);
        for (const [side, name] of [
          ["me", me.playerName],
          ["op", other.playerName],
        ]) {
          const bar = page.locator(
            `[data-testid="duel-player-life"][data-player="${side}"]`,
          );
          await expect(bar).toContainText(name);
          await expect(bar).toHaveAttribute("data-life", "8000");
        }
      }
      await checkBoard(5);
      await expect(field).toHaveCount(0);
      expect(connections[0].seat).toBe(0);
      await page.screenshot({ path: info.outputPath("before.png") });
      await disconnect();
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
      await reconnect();
      await expect(field).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
      await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 1");
      await checkBoard(5);
      expect(connections[1].seat).toBe(0);
      expect(connections).toHaveLength(2);
      expect(connections[1].sent.slice(0, 3)).toEqual([
        CTOS_PLAYER_INFO,
        CTOS_JOIN_GAME,
        CTOS_UPDATE_DECK,
      ]);
      expect(connections[1].sent).not.toContain(CTOS_HS_READY);
      await page.screenshot({ path: info.outputPath("resumed.png") });
      await endTurn(opponent);
      await expectMyTurn(page, 30_000);
      await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 2");
      // Lose a second transport with an active command. The restored prompt must
      // target the new socket, without advancing the same turn twice.
      await phase.click();
      await expect(page.getByTestId("duel-phase-picker")).toBeVisible();
      await disconnect();
      await expect(phase).toBeDisabled();
      await expect(page.getByTestId("duel-phase-picker")).toBeHidden();
      await page.screenshot({ path: info.outputPath("phase-disabled.png") });
      await reconnect();
      await expectMyTurn(page, 30_000);
      await expect(page.getByTestId("session-unavailable")).toHaveCount(0);
      expect(connections).toHaveLength(3);
      expect(connections[2].seat).toBe(0);
      await checkBoard(6);
      await expect(field).toHaveCount(1);
      await expect(page.getByTestId("duel-phase-picker")).toBeHidden();
      expect(connections[2].sent).not.toContain(CTOS_RESPONSE);
      await expect(page.getByTestId("duel-phase-turn")).toHaveText("TURN 2");
      await page.screenshot({ path: info.outputPath("command.png") });
      await endTurn(page);
      await expectMyTurn(opponent, 30_000);
      await expect(opponent.getByTestId("duel-phase-turn")).toHaveText(
        "TURN 3",
      );
      await opponent.screenshot({ path: info.outputPath("opponent.png") });
      // End phase (7) may be followed by an automatic pass (-1) on an empty chain.
      expect(connections[2].responses.filter((value) => value !== -1)).toEqual([
        7,
      ]);
      console.log({
        server: new URL(connections[0].socket.url()).host,
        seats: connections.map(({ seat }) => seat),
        responses: connections[2].responses,
      });
      if (standalone) await surrenderAndClosePage(page);
      else {
        await disconnect();
        await surrenderAndClosePage(opponent);
        await reconnect();
        const banner = page.getByTestId("connection-status");
        await expect(banner).toContainText("无法恢复原对局", {
          timeout: 30_000,
        });
        await expect(resume).toHaveCount(0);
        expect(connections[3].sent).not.toContain(CTOS_HS_READY);
        await page.screenshot({ path: info.outputPath("ended.png") });
        await banner.getByRole("button", { name: "返回大厅" }).click();
        await expect(page).toHaveURL(/\/match/);
      }
    } finally {
      await opponent.close();
    }
  });
}
