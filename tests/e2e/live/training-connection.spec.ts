import { writeFile } from "node:fs/promises";

import {
  expect,
  type Page,
  test,
  type WebSocket as Socket,
} from "@playwright/test";
import { YGOProStocJoinGame } from "ygopro-msg-encode";

import { servers } from "../../../neos.config.prod.json";
import { YgoProPacket } from "../../../src/api/ocgcore/ocgAdapter/packet";
import {
  MSG_DRAW,
  MSG_MOVE,
  MSG_NEW_TURN,
  MSG_SELECT_IDLE_CMD,
  MSG_WIN,
  STOC_DUEL_END,
  STOC_GAME_MSG,
  STOC_JOIN_GAME,
  STOC_TIME_LIMIT,
} from "../../../src/api/ocgcore/ocgAdapter/protoDecl";
import { returningDeckEditor } from "../helpers/deckTour";
import {
  activateHandCard,
  duelCard,
  expectMyTurn,
  installOnlyLiveDeck,
  LIVE_E2E_ENABLED,
  normalSummonToMainMonsterZone,
  setChainSetting,
} from "../helpers/live";

const elf = 15025844;
const upstart = 70368879;
const long = process.env.LIVE_TRAINING_LONG === "1";

const server = servers.find(({ name }) => name === "pre-release")!;
const origin = new URL(`wss://${server.ip}:${server.port}`).origin;

interface Session {
  socket: Socket;
  room?: YGOProStocJoinGame["info"];
  game: number[];
  lastSend: number;
  closedAt?: number;
  timed: boolean;
  ended: boolean;
}

async function observe(page: Page, mode: string) {
  const events: string[] = [];
  const log = (event: string) => {
    const line = new Date().toISOString() + " " + event;
    events.push(line);
    if (!event.startsWith("receive") || event.includes(`game/${MSG_NEW_TURN}`))
      console.log(mode, line);
  };
  await page.exposeFunction("recordTrainingEvent", log);
  await page.addInitScript((origin) => {
    const log = (
      window as unknown as {
        recordTrainingEvent: (event: string) => void;
      }
    ).recordTrainingEvent;
    window.addEventListener("error", () => log("script_error"));
    window.addEventListener("unhandledrejection", () =>
      log("unhandled_rejection"),
    );
    window.WebSocket = class extends WebSocket {
      close(...args: Parameters<WebSocket["close"]>) {
        if (new URL(this.url).origin === origin) log("client close requested");
        super.close(...args);
      }

      constructor(...args: ConstructorParameters<typeof WebSocket>) {
        super(...args);
        if (new URL(this.url).origin !== origin) return;
        this.addEventListener("error", () => log("ws_error"));
        this.addEventListener("close", (e) =>
          log(`close ${e.code} clean=${e.wasClean}`),
        );
      }
    };
  }, origin);
  const sessions: Session[] = [];
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).origin !== origin) return;
    const session: Session = {
      socket,
      game: [],
      lastSend: 0,
      timed: false,
      ended: false,
    };
    sessions.push(session);
    socket.on("close", () => {
      session.closedAt = Date.now();
    });
    socket.on("framesent", ({ payload }) => {
      if (!Buffer.isBuffer(payload)) return;
      log("send " + payload[2]);
      session.lastSend = Date.now();
    });
    socket.on("framereceived", ({ payload }) => {
      if (!Buffer.isBuffer(payload)) return;
      const kinds = [];
      for (const { proto, exData } of YgoProPacket.deserialize(
        Uint8Array.from(payload).buffer,
      )) {
        kinds.push(
          proto === STOC_GAME_MSG ? "game/" + exData[0] : String(proto),
        );
        if (proto === STOC_JOIN_GAME) {
          const { info } = new YGOProStocJoinGame().fromPayload(exData);
          session.room = info;
          log(
            `join limit=${info.time_limit} hand=${
              info.start_hand
            } noShuffle=${!!info.no_shuffle_deck}`,
          );
        }
        if (proto === STOC_GAME_MSG) {
          session.game.push(exData[0]);
          if (exData[0] === MSG_WIN) session.ended = true;
        }
        if (proto === STOC_DUEL_END) session.ended = true;
        if (proto === STOC_TIME_LIMIT) session.timed = true;
      }
      log("receive " + kinds.join(" "));
    });
  });
  return { events, log, sessions };
}

function checkLive(session: Session) {
  expect(session.socket.isClosed()).toBe(false);
  expect(session.ended).toBe(false);
  expect(session.timed).toBe(false);
  expect(session.game.filter((kind) => kind === MSG_NEW_TURN)).toHaveLength(1);
}

async function mainPhase(page: Page) {
  await expectMyTurn(page, 60000);
  await expect(page.getByTestId("duel-phase-select")).toHaveAttribute(
    "data-current-phase",
    "main1",
  );
  await expect(page.getByTestId("duel-phase-turn")).toContainText("1");
}

// The long idle case characterizes a server policy. Do not accept a generic
// failure, an earlier transport loss, or a normal end of the game.
async function checkIdleClose(page: Page, session: Session, events: string[]) {
  expect(events.some((line) => line.endsWith("client close requested"))).toBe(
    false,
  );
  expect(session.closedAt).toBeDefined();
  expect(Math.abs(session.closedAt! - session.lastSend - 300_000)).toBeLessThan(
    10_000,
  );
  expect(events.some((line) => line.endsWith("close 1000 clean=true"))).toBe(
    true,
  );
  expect(session.ended).toBe(false);
  expect(session.timed).toBe(false);
  expect(session.game.filter((kind) => kind === MSG_NEW_TURN)).toHaveLength(1);
  await expect(page.getByTestId("connection-status")).toHaveAttribute(
    "data-phase",
    "disconnected",
  );
  await expect(page.getByTestId("session-unavailable")).toBeVisible();
  await expect(page.getByTestId("duel-end-modal")).toHaveCount(0);
  const phase = page.getByTestId("duel-phase-select");
  await expect(phase).toHaveAttribute("data-current-phase", "main1");
  await expect(phase).toBeDisabled();
}

async function openEditor(page: Page) {
  // Enter through the lobby so a resource failure can be retried even
  // while the editor loader is waiting for its banlist and strings.
  await page.goto("/match");
  await page
    .getByRole("link", { name: "组卡", exact: true })
    .click({ timeout: 30000 });
  const start = page.getByTestId("deck-start-training");
  const retry = page.getByRole("button", { name: "重新加载资源" });
  for (let attempt = 0; attempt < 2; attempt++) {
    await start.or(retry).first().waitFor({ timeout: 90000 });
    if (!(await retry.isVisible())) break;
    await retry.click();
    await expect(retry).toBeHidden();
  }
  await start.click({ timeout: 90000 });
}

test.describe.configure({ mode: "parallel" });
for (const mode of long ? ["active", "thinking", "idle"] : ["active", "idle"]) {
  const guard = mode === "idle" && long;
  const title = guard
    ? "editor training reports the five-minute server idle close without a duel result"
    : `editor training accepts a summon and restarts after ${mode} play`;
  test(title, async ({ page }, info) => {
    test.skip(!LIVE_E2E_ENABLED);
    const duration = long ? 900_000 : 6000;
    const rounds = long ? 20 : 2;
    test.setTimeout(duration + 360000);
    await returningDeckEditor({ page });
    await installOnlyLiveDeck(page, {
      deckName: "Training",
      main: [elf, elf, elf, elf, ...Array<number>(rounds + 2).fill(upstart)],
      extra: [],
      side: [],
    });
    const trace = await observe(page, mode);
    try {
      await openEditor(page);
      await expect(page.getByTestId("training-first")).toBeChecked();
      await expect(page.getByTestId("training-no-shuffle")).toBeChecked();
      await expect(page.getByTestId("training-hand-size")).toHaveValue("5");
      await page.locator("#training-start").click();

      async function opening(index: number) {
        await expect
          .poll(() => trace.sessions[index]?.room?.time_limit, {
            timeout: 30000,
          })
          .toBe(0);
        await mainPhase(page);
        const session = trace.sessions[index];
        expect(session.room?.start_hand).toBe(5);
        expect(session.room?.no_shuffle_deck).toBeTruthy();
        await expect(duelCard(page, { zone: "HAND", code: elf })).toHaveCount(
          4,
        );
        await expect(
          duelCard(page, { zone: "HAND", code: upstart }),
        ).toHaveCount(1);
        checkLive(session);
        return session;
      }
      const session = await opening(0);
      await setChainSetting(page, "ignore");
      trace.log("main1 ready");
      async function pause(ms: number) {
        const lastSend = session.lastSend;
        await page.waitForTimeout(ms);
        expect(session.lastSend).toBe(lastSend);
        if (!guard) checkLive(session);
      }
      async function playSpell() {
        const mark = session.game.length;
        await activateHandCard(page, upstart);
        await expect.poll(() => session.game.slice(mark)).toContain(MSG_DRAW);
        await mainPhase(page);
      }

      if (mode === "active") {
        const start = Date.now();
        for (let i = 1; i <= rounds; i++) {
          await playSpell();
          const next = start + i * (duration / rounds);
          await page.waitForTimeout(Math.max(0, next - Date.now()));
          checkLive(session);
        }
      } else if (mode === "thinking") {
        await pause(225_000);
        for (let i = 0; i < 3; i++) {
          await playSpell();
          await pause(225_000);
        }
      } else {
        await pause(duration);
      }
      expect(trace.sessions).toHaveLength(1);
      if (guard) {
        await checkIdleClose(page, session, trace.events);
        trace.log("idle close verified, input blocked at 15 minutes");
        await page
          .getByTestId("connection-status")
          .getByRole("button", { name: "返回编辑器" })
          .click();
        await expect(page.getByTestId("deck-start-training")).toBeEnabled();
        return;
      }
      trace.log("summon");
      const mark = session.game.length;
      await normalSummonToMainMonsterZone(page, { cardCode: elf, sequence: 2 });
      await mainPhase(page);
      await expect
        .poll(() => {
          const move = session.game.indexOf(MSG_MOVE, mark);
          return (
            move >= mark && session.game.includes(MSG_SELECT_IDLE_CMD, move + 1)
          );
        })
        .toBe(true);
      checkLive(session);
      await page.screenshot({ path: info.outputPath(mode + ".png") });
      trace.log("restart requested");
      await page.getByTestId("training-restart").click();
      await opening(1);
      trace.log("restart verified");
    } finally {
      const path = info.outputPath(mode + ".txt");
      await writeFile(path, trace.events.join("\n") + "\n");
      await info.attach("training", {
        path,
        contentType: "text/plain",
      });
    }
  });
}
